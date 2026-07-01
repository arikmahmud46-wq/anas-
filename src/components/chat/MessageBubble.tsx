import { useState } from "react";
import { Message, useChat } from "../../context/ChatContext";
import { format } from "date-fns";
import { Trash2, Reply } from "lucide-react";
import { cn } from "../../utils/cn";

export interface MessageBubbleProps {
  message: Message;
  isMe: boolean;
  showAvatar: boolean;
  onReply: () => void;
}

export const MessageBubble = ({ message, isMe, showAvatar, onReply }: MessageBubbleProps) => {
  const { deleteMessage, messages } = useChat();
  const [showActions, setShowActions] = useState(false);
  
  const repliedMessage = message.replyToId ? messages.find(m => m.id === message.replyToId) : null;

  return (
    <div className={cn("flex w-full group mb-1 items-end", isMe ? "justify-end" : "justify-start")}>
      {!isMe && showAvatar ? (
         <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-yellow-400 to-pink-600 p-[2px] mr-2 self-end mb-5">
           <div className="w-full h-full rounded-full bg-gray-900 border-2 border-black" />
         </div>
      ) : !isMe && !showAvatar ? (
        <div className="w-8 mr-2" /> 
      ) : null}

      <div className={cn(
        "flex items-center gap-2 max-w-[75%]",
        isMe ? "flex-row-reverse" : "flex-row"
      )}>
        <div className="flex flex-col min-w-0 relative">
          {repliedMessage && (
             <div className="text-[10px] text-gray-400 mb-1 ml-2 bg-gray-800/50 p-2 rounded-lg self-start border-l-2 border-gray-600 flex items-center gap-2 max-w-full truncate">
               <Reply className="w-3 h-3" />
               <span className="truncate">
                 {repliedMessage.isDeleted ? "Deleted message" : 
                  repliedMessage.type === 'image' ? "Image" :
                  repliedMessage.type === 'audio' ? "Audio" :
                  repliedMessage.content}
               </span>
             </div>
          )}

          <div 
            onClick={() => setShowActions(!showActions)}
            className={cn(
              "px-4 py-2 rounded-2xl break-words relative cursor-pointer select-none transition-transform duration-150 active:scale-[0.99]",
              isMe ? "bg-blue-600 text-white rounded-br-sm" : "bg-[#262626] text-white rounded-bl-sm",
              message.isDeleted && "bg-transparent border border-red-900/50 text-gray-500 italic"
            )}
          >
            {message.isDeleted ? (
              <span>Message unsent</span>
            ) : message.type === "image" ? (
               <img src={message.content} alt="Shared" className="max-w-full rounded-lg" />
            ) : message.type === "audio" ? (
               <div className="flex items-center gap-2 min-w-[200px]">
                  <audio controls src={message.content} className="w-full h-8" />
               </div>
            ) : (
              <span>{message.content}</span>
            )}
          </div>
          
          {/* Timestamp Row */}
          <span className={cn(
              "text-[10px] text-gray-500 mt-1 block",
              isMe ? "text-right" : "text-left"
          )}>
              {format(message.timestamp, "h:mm a")}
          </span>

          {/* Actions Row on the side (Absolute) */}
          {!message.isDeleted && (
            <div className={cn(
              "absolute top-1/2 -translate-y-1/2 flex items-center gap-1.5 bg-[#1a1a1a]/95 border border-gray-800/80 backdrop-blur rounded-full px-2 py-1 transition-all duration-200 shadow-xl z-20 whitespace-nowrap",
              isMe ? "right-full mr-2" : "left-full ml-2",
              showActions ? "opacity-100 scale-100 pointer-events-auto visible" : "opacity-0 scale-90 pointer-events-none invisible"
            )}>
              <button 
                onClick={(e) => {
                  e.stopPropagation();
                  onReply();
                  setShowActions(false);
                }} 
                className="p-1 hover:text-blue-400 text-gray-400 rounded-full hover:bg-white/5 transition-colors"
                title="Reply"
              >
                <Reply className="w-3.5 h-3.5" />
              </button>
              {isMe && (
                <button 
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteMessage(message.id);
                    setShowActions(false);
                  }} 
                  className="p-1 hover:text-red-400 text-gray-400 rounded-full hover:bg-white/5 transition-colors"
                  title="Unsend"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
