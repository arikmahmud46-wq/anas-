import React, { createContext, useContext, useEffect, useState, useRef } from "react";
import { v4 as uuidv4 } from "uuid";
import toast from "react-hot-toast";
import { supabase } from "../lib/supabase";

export type Message = {
  id: string;
  senderId: string;
  receiverId: string;
  content: string;
  type: "text" | "audio" | "image";
  timestamp: number;
  replyToId?: string;
  isDeleted?: boolean;
};

export type User = {
  id: string;
  name: string;
};

interface ChatContextType {
  user: User;
  messages: Message[];
  sendMessage: (content: string, type?: "text" | "audio" | "image", replyToId?: string) => Promise<void>;
  deleteMessage: (id: string) => Promise<void>;
  friendId: string | null;
  setFriendId: (id: string | null) => void;
  unreadCount: number;
  clearUnread: () => void;
  isLoading: boolean;
  isChatOpen: boolean;
  setIsChatOpen: (isOpen: boolean) => void;
  requestNotificationPermission: () => void;
}

const ChatContext = createContext<ChatContextType | undefined>(undefined);

// Room IDs are prefixed with "room_" (see ChatModal's Public Rooms list).
// Unlike 1-on-1 chats, a room has many possible senders, so message
// filtering/relevance checks need different logic for rooms vs direct chats.
const isRoomId = (id: string) => id.startsWith("room_");

const getDisplayName = (id: string) => {
  if (id.startsWith("room_")) {
    return id
      .slice("room_".length)
      .split("_")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");
  }
  return id.length > 16 ? `${id.slice(0, 16)}…` : id;
};

export const ChatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user] = useState<User>(() => {
    const saved = localStorage.getItem("studyhub_user");
    const newId = `guest_${uuidv4().slice(0, 8)}`; 
    if (saved) {
        try {
            const parsed = JSON.parse(saved);
            if (!parsed.id) return { id: newId, name: newId };
            return parsed;
        } catch {
            return { id: newId, name: newId };
        }
    }
    const newUser = { id: newId, name: newId };
    localStorage.setItem("studyhub_user", JSON.stringify(newUser));
    return newUser;
  });

  const [messages, setMessages] = useState<Message[]>([]);
  const [friendId, setFriendId] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);

  // Refs for accessing state inside callbacks without re-subscribing
  const friendIdRef = useRef(friendId);
  const isChatOpenRef = useRef(isChatOpen);
  const userRef = useRef(user);
  const unreadCountRef = useRef(unreadCount);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    friendIdRef.current = friendId;
    if (friendId && isChatOpen) {
      localStorage.setItem("studyhub_last_seen_time", Date.now().toString());
    }
  }, [friendId, isChatOpen]);

  useEffect(() => {
    isChatOpenRef.current = isChatOpen;
    if (isChatOpen) {
        setUnreadCount(0);
        localStorage.setItem("studyhub_last_seen_time", Date.now().toString());
        document.title = "StudyHub - Master Mathematics";
    }
  }, [isChatOpen]);

  useEffect(() => {
    unreadCountRef.current = unreadCount;
    if (unreadCount > 0 && !isChatOpen) {
        document.title = `(Meow ${unreadCount}) StudyHub`;
    } else if (unreadCount === 0) {
        document.title = "StudyHub - Master Mathematics";
    }
  }, [unreadCount, isChatOpen]);

  const syncMissedMessages = async () => {
    const lastSeenStr = localStorage.getItem("studyhub_last_seen_time");
    if (!lastSeenStr) return;
    const lastSeenTime = parseInt(lastSeenStr, 10);
    if (isNaN(lastSeenTime)) return;

    try {
      const { data, error } = await supabase
        .from('messages')
        .select('id')
        .eq('receiver_id', user.id)
        .gt('created_at', new Date(lastSeenTime).toISOString());

      if (error) {
        console.error('Error syncing missed messages:', error);
      } else if (data && data.length > 0) {
        const missedCount = data.length;
        setUnreadCount(missedCount);
        unreadCountRef.current = missedCount;
      }
    } catch (err) {
      console.error('Error syncing missed messages:', err);
    }
  };

  useEffect(() => {
    syncMissedMessages();

    const handleVisibilityChange = async () => {
      if (document.visibilityState === 'visible') {
        if (!isChatOpenRef.current) {
          await syncMissedMessages();
        } else if (friendIdRef.current) {
          const currentFriend = friendIdRef.current;
          try {
            let query = supabase
              .from('messages')
              .select('*')
              .order('created_at', { ascending: true });

            if (isRoomId(currentFriend)) {
              query = query.eq('receiver_id', currentFriend);
            } else {
              query = query.in('sender_id', [user.id, currentFriend]).in('receiver_id', [user.id, currentFriend]);
            }

            const { data, error } = await query;
            if (!error && data) {
              const mapped = data.map((msg: any) => ({
                id: msg.id,
                senderId: msg.sender_id,
                receiverId: msg.receiver_id,
                content: msg.content,
                type: msg.type as "text" | "audio" | "image",
                timestamp: new Date(msg.created_at).getTime(),
                replyToId: msg.reply_to_id,
                isDeleted: msg.is_deleted
              }));
              setMessages(mapped);
            }
          } catch (e) {
            console.warn(e);
          }
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [user.id]);

  const requestNotificationPermission = () => {
    if ("Notification" in window && Notification.permission !== "granted") {
      try {
        const promise = Notification.requestPermission();
        if (promise && typeof promise.then === "function") {
          promise.then(() => {}).catch(() => {});
        }
      } catch (e) {
        // Fallback for callback-only signature in older Safari
        try {
          Notification.requestPermission();
        } catch (err) {}
      }
    }
  };

  // Fetch messages when friendId changes
  useEffect(() => {
    if (!friendId) {
      setMessages([]);
      return;
    }

    const fetchMessages = async () => {
      setIsLoading(true);
      try {
        let query = supabase
          .from('messages')
          .select('*')
          .order('created_at', { ascending: true });

        if (isRoomId(friendId)) {
          // Rooms are shared: show every message addressed to the room,
          // regardless of who sent it.
          query = query.eq('receiver_id', friendId);
        } else {
          // Direct chat: only messages between the current user and friendId.
          query = query.in('sender_id', [user.id, friendId]).in('receiver_id', [user.id, friendId]);
        }

        const { data, error } = await query;

        if (error) {
          console.warn('Could not fetch messages:', error.message || error);
          toast.error('Failed to load messages');
        } else if (data) {
          const mappedMessages: Message[] = data.map((msg: any) => ({
            id: msg.id,
            senderId: msg.sender_id,
            receiverId: msg.receiver_id,
            content: msg.content,
            type: msg.type as "text" | "audio" | "image",
            timestamp: new Date(msg.created_at).getTime(),
            replyToId: msg.reply_to_id,
            isDeleted: msg.is_deleted
          }));
          setMessages(mappedMessages);
        }
      } catch (err) {
        console.error('Error:', err);
      } finally {
        setIsLoading(false);
      }
    };

    fetchMessages();
  }, [friendId, user.id]);

  // Real-time subscription
  useEffect(() => {
    const channel = supabase
      .channel('public:messages')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages',
        },
        (payload) => {
          const currentFriendId = friendIdRef.current;
          const currentUser = userRef.current;
          const chatOpen = isChatOpenRef.current;

          if (payload.eventType === 'INSERT') {
            const newMsg = payload.new;
            
            // Check if message is relevant to the current conversation
            const isRelevant = !!currentFriendId && (
              isRoomId(currentFriendId)
                ? newMsg.receiver_id === currentFriendId
                : (
                    (newMsg.sender_id === currentUser.id && newMsg.receiver_id === currentFriendId) ||
                    (newMsg.sender_id === currentFriendId && newMsg.receiver_id === currentUser.id)
                  )
            );

            if (isRelevant) {
              const mappedMsg: Message = {
                id: newMsg.id,
                senderId: newMsg.sender_id,
                receiverId: newMsg.receiver_id,
                content: newMsg.content,
                type: newMsg.type as "text" | "audio" | "image",
                timestamp: new Date(newMsg.created_at).getTime(),
                replyToId: newMsg.reply_to_id,
                isDeleted: newMsg.is_deleted
              };
              setMessages((prev) => [...prev, mappedMsg]);
            }

            // Handle Notifications
            // Notify if:
            // 1. Message is for ME
            // 2. AND (Chat is closed OR Tab is hidden OR Not chatting with sender)
            const isForMeDirect = newMsg.receiver_id === currentUser.id;
            const isFromOtherInRoom = newMsg.receiver_id.startsWith("room_") && newMsg.sender_id !== currentUser.id;

            if (isForMeDirect || isFromOtherInRoom) {
                 const targetId = isForMeDirect ? newMsg.sender_id : newMsg.receiver_id;
                 const isChattingWithSender = (chatOpen && currentFriendId === targetId);
                 const isHidden = document.hidden;
                 
                 if (!isChattingWithSender || isHidden) {
                     // Determine clean text for body
                     const senderDisplay = newMsg.sender_id.startsWith("guest_") 
                       ? `Guest (${newMsg.sender_id.slice(-4)})` 
                       : newMsg.sender_id;
                     const bodyText = newMsg.type === "text" 
                       ? newMsg.content 
                       : newMsg.type === "image" 
                       ? "📷 Shared an image" 
                       : "🎤 Voice message";

                     const notificationBody = isFromOtherInRoom
                       ? `[#${getDisplayName(newMsg.receiver_id)}] ${senderDisplay}: ${bodyText}`
                       : `${senderDisplay}: ${bodyText}`;

                     const notificationTitle = isFromOtherInRoom 
                       ? `New in #${getDisplayName(newMsg.receiver_id)}` 
                       : "New Secret Message";

                     const newCount = unreadCountRef.current + 1;
                     unreadCountRef.current = newCount;
                     setUnreadCount(newCount);

                     // System Notification
                     if ("Notification" in window && Notification.permission === "granted") {
                       const options = {
                         body: notificationBody,
                         icon: "/icon.svg",
                         tag: "studyhub-chat",
                         vibrate: [200, 100, 200]
                       };

                       // Use the Service Worker for notification if available (better for mobile background)
                       if ('serviceWorker' in navigator) {
                         navigator.serviceWorker.ready.then(registration => {
                           registration.showNotification(notificationTitle, options);
                         }).catch(() => {
                           try {
                             new Notification(notificationTitle, options);
                           } catch (e) {}
                         });
                       } else {
                         // Fallback to standard notification
                         try {
                           new Notification(notificationTitle, options);
                         } catch (err) {}
                       }
                     }

                     // Toast Notification inside the app
                     toast.custom((t) => (
                         <div className={`${t.visible ? 'animate-enter' : 'animate-leave'} max-w-md w-full bg-[#1c1c1e] shadow-lg rounded-2xl pointer-events-auto flex ring-1 ring-black ring-opacity-5 p-4 border border-gray-800`}>
                           <div className="flex-1">
                             <p className="text-xs text-blue-400 font-semibold mb-1 uppercase tracking-wider">
                               {isFromOtherInRoom ? `Room Alert (#${getDisplayName(newMsg.receiver_id)})` : "Direct Message"}
                             </p>
                             <p className="text-sm font-semibold text-white">
                               {isFromOtherInRoom ? senderDisplay : "Someone is texting you"}
                             </p>
                             <p className="text-xs text-gray-400 mt-1 truncate">
                               {bodyText}
                             </p>
                           </div>
                         </div>
                     ), { duration: 4000 });
                 }
            }

          } else if (payload.eventType === 'UPDATE') {
             const updatedMsg = payload.new;
             setMessages(prev => prev.map(msg => {
                 if (msg.id === updatedMsg.id) {
                     return {
                        ...msg,
                        content: updatedMsg.content,
                        isDeleted: updatedMsg.is_deleted
                     };
                 }
                 return msg;
             }));
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []); 

  const sendMessage = async (content: string, type: "text" | "audio" | "image" = "text", replyToId?: string) => {
    if (!friendId) {
        toast.error("No active chat!");
        return;
    }

    const newMessage = {
      sender_id: user.id,
      receiver_id: friendId,
      content: content,
      type,
      reply_to_id: replyToId,
      is_deleted: false,
    };

    const { error } = await supabase.from('messages').insert(newMessage);

    if (error) {
        console.error('Error sending message:', error);
        toast.error('Failed to send message');
    }
  };

  const deleteMessage = async (id: string) => {
    const { error } = await supabase
        .from('messages')
        .update({ is_deleted: true, content: 'Message unsent' })
        .eq('id', id);
        
    if (error) {
        console.error('Error deleting message:', error);
        toast.error('Failed to delete message');
    }
  };

  const clearUnread = () => {
    setUnreadCount(0);
    localStorage.setItem("studyhub_last_seen_time", Date.now().toString());
  };

  return (
    <ChatContext.Provider
      value={{
        user,
        messages,
        sendMessage,
        deleteMessage,
        friendId,
        setFriendId,
        unreadCount,
        clearUnread,
        isLoading,
        isChatOpen,
        setIsChatOpen,
        requestNotificationPermission
      }}
    >
      {children}
    </ChatContext.Provider>
  );
};

export const useChat = () => {
  const context = useContext(ChatContext);
  if (!context) throw new Error("useChat must be used within a ChatProvider");
  return context;
};
