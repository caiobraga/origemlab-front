import { useState, useEffect, useRef } from "react";
import { Send, Loader2, Bot, User, X, MessageCircle, Maximize2, Minimize2, Trash2, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import EditalMarkdown from "@/components/EditalMarkdown";
import { useAuth } from "@/contexts/AuthContext";
import { useUserProfile } from "@/hooks/useUserProfile";
import { useSubscriptionEntitlements } from "@/hooks/useSubscriptionEntitlements";
import { subscriptionUpgradeMessage } from "@/lib/subscriptionEntitlements";
import {
  ChatMessage,
  PROMPT_LEITURA_DINAMICA,
  sendChatMessage,
  saveChatHistory,
  loadChatHistory,
} from "@/lib/editalChat";
import { isAiTimeoutError } from "@/lib/backendApi";
import { USER_MESSAGES } from "@/lib/userMessages";
import { toast } from "sonner";

interface EditalChatProps {
  editalId: string;
}

const SUGESTOES: Array<{ label: string; prompt: string }> = [
  { label: "Leitura dinâmica do edital", prompt: PROMPT_LEITURA_DINAMICA },
  { label: "Sou elegível para este edital?", prompt: "Sou elegível para submeter neste edital? Compare com o meu perfil." },
  {
    label: "O que posso financiar?",
    prompt: "Quais itens posso financiar (custeio, capital, bolsas, pessoal)? O que é vedado? Posso usar fundação de apoio?",
  },
  { label: "Como é a pontuação?", prompt: "Quais são os critérios de seleção, os pesos e a nota mínima para ser aprovado?" },
  { label: "Quais documentos enviar?", prompt: "Quais documentos preciso enviar na submissão e onde submeto?" },
];

export default function EditalChat({ editalId }: EditalChatProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const { user } = useAuth();
  const { profile } = useUserProfile();
  const { proFeatures } = useSubscriptionEntitlements();
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMessages(loadChatHistory(editalId));
  }, [editalId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isLoading]);

  const send = async (text: string) => {
    const content = text.trim();
    if (!content || isLoading) return;
    if (!user) {
      toast.error("Você precisa estar logado para usar o chat");
      return;
    }
    if (!proFeatures) {
      toast.error(subscriptionUpgradeMessage("edital_chat"));
      return;
    }

    const userMessage: ChatMessage = { id: Date.now().toString(), role: "user", content, timestamp: new Date() };
    const history = messages;
    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setInput("");
    setIsLoading(true);
    // Respostas longas (leitura dinâmica, tabelas) ficam melhores no painel largo.
    if (content === PROMPT_LEITURA_DINAMICA) setExpanded(true);

    try {
      const reply = await sendChatMessage(content, editalId, user, profile, history);
      const updated = [
        ...newMessages,
        {
          id: (Date.now() + 1).toString(),
          role: "assistant" as const,
          content: reply.content,
          fontes: reply.fontes,
          timestamp: new Date(),
        },
      ];
      setMessages(updated);
      saveChatHistory(editalId, updated);
    } catch (error: any) {
      console.error("[EditalChat] erro ao enviar mensagem:", error);
      const errorMsg = typeof error?.message === "string" ? error.message.trim() : "";
      const timedOut =
        error?.name === "AbortError" || isAiTimeoutError(error) || errorMsg === USER_MESSAGES.slowResponse;
      const errorMessageText = timedOut ? USER_MESSAGES.slowResponse : errorMsg || USER_MESSAGES.generic;
      toast.error(
        timedOut
          ? "A resposta demorou mais que o esperado."
          : errorMessageText === USER_MESSAGES.offline
            ? "Sem conexão com o servidor."
            : "Erro ao enviar mensagem. Tente novamente.",
      );
      const updated = [
        ...newMessages,
        { id: (Date.now() + 1).toString(), role: "assistant" as const, content: errorMessageText, timestamp: new Date(), erro: true },
      ];
      setMessages(updated);
      saveChatHistory(editalId, updated);
    } finally {
      setIsLoading(false);
    }
  };

  const limpar = () => {
    setMessages([]);
    saveChatHistory(editalId, []);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send(input);
    }
  };

  const panelSize = expanded
    ? "md:w-[min(760px,calc(100vw-3rem))] md:h-[calc(100vh-8rem)] max-h-none"
    : "md:w-[420px] md:h-[640px] max-h-[720px]";

  return (
    <>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="fixed bottom-4 right-4 md:bottom-6 md:right-6 w-14 h-14 md:w-16 md:h-16 bg-primary text-white rounded-sm shadow-md transition-colors flex items-center justify-center z-50"
        aria-label={isOpen ? "Fechar chat do edital" : "Conversar com o edital"}
      >
        {isOpen ? (
          <X className="w-5 h-5 md:w-6 md:h-6" />
        ) : (
          <>
            <MessageCircle className="w-5 h-5 md:w-6 md:h-6" />
            {messages.length > 0 && (
              <span className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 rounded-full flex items-center justify-center text-xs font-bold">
                {messages.length > 9 ? "9+" : messages.length}
              </span>
            )}
          </>
        )}
      </button>

      {isOpen && (
        <>
          <div
            className="fixed inset-0 bg-black/20 backdrop-blur-sm z-40 md:hidden"
            onClick={() => setIsOpen(false)}
            aria-hidden="true"
          />

          <div
            className={`fixed bottom-0 right-0 left-0 md:bottom-24 md:right-6 md:left-auto w-full h-[88vh] ${panelSize} bg-white rounded-t-md md:rounded-md border border-border shadow-xl z-50 flex flex-col animate-in fade-in-0 zoom-in-95 duration-200 overflow-hidden`}
            role="dialog"
            aria-label="Conversar com o edital"
          >
            <div className="flex-shrink-0 px-3 py-2.5 md:px-4 border-b border-border bg-secondary flex items-center gap-2">
              <div className="w-8 h-8 rounded-sm bg-primary flex items-center justify-center flex-shrink-0">
                <Bot className="w-4 h-4 text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-bold text-sm md:text-base text-gray-900 truncate">Converse com o edital</h3>
                <p className="text-xs text-gray-600 truncate">Respostas com base no texto integral, com fonte e página</p>
              </div>
              {messages.length > 0 && (
                <button
                  onClick={limpar}
                  className="p-1.5 hover:bg-gray-200 rounded-full"
                  aria-label="Limpar conversa"
                  title="Limpar conversa"
                >
                  <Trash2 className="w-4 h-4 text-gray-600" />
                </button>
              )}
              <button
                onClick={() => setExpanded((v) => !v)}
                className="hidden md:inline-flex p-1.5 hover:bg-gray-200 rounded-full"
                aria-label={expanded ? "Reduzir painel" : "Ampliar painel"}
                title={expanded ? "Reduzir" : "Ampliar"}
              >
                {expanded ? <Minimize2 className="w-4 h-4 text-gray-600" /> : <Maximize2 className="w-4 h-4 text-gray-600" />}
              </button>
              <button
                onClick={() => setIsOpen(false)}
                className="p-1.5 hover:bg-gray-200 rounded-full"
                aria-label="Fechar chat"
              >
                <X className="w-5 h-5 text-gray-600" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 md:p-4 min-h-0 overscroll-contain">
              <div className="space-y-4">
                {messages.length === 0 ? (
                  <div className="py-4">
                    <p className="text-sm md:text-base font-medium text-gray-900 mb-1">Pergunte qualquer coisa sobre este edital.</p>
                    <p className="text-xs md:text-sm text-gray-500 mb-4">
                      A IA lê o edital e os anexos inteiros e cita a página de onde tirou cada informação.
                    </p>
                    <div className="flex flex-col gap-2">
                      {SUGESTOES.map((s) => (
                        <button
                          key={s.label}
                          onClick={() => void send(s.prompt)}
                          disabled={isLoading}
                          className="text-left text-sm px-3 py-2 rounded-md border border-border hover:border-primary hover:bg-secondary transition-colors"
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((message) =>
                    message.role === "user" ? (
                      <div key={message.id} className="flex gap-2 justify-end">
                        <div className="max-w-[85%] rounded-2xl rounded-br-sm px-3 py-2 bg-primary text-white text-sm whitespace-pre-wrap break-words">
                          {message.content === PROMPT_LEITURA_DINAMICA ? "Leitura dinâmica do edital" : message.content}
                        </div>
                        <div className="w-7 h-7 rounded-sm bg-gray-400 flex items-center justify-center flex-shrink-0 mt-0.5">
                          <User className="w-3.5 h-3.5 text-white" />
                        </div>
                      </div>
                    ) : (
                      <div key={message.id} className="flex gap-2">
                        <div className="w-7 h-7 rounded-sm bg-secondary border border-border flex items-center justify-center flex-shrink-0 mt-0.5">
                          <Bot className="w-3.5 h-3.5 text-primary" />
                        </div>
                        <div className="min-w-0 flex-1">
                          {message.erro ? (
                            <p className="text-sm text-red-700">{message.content}</p>
                          ) : (
                            <EditalMarkdown fontes={message.fontes}>{message.content}</EditalMarkdown>
                          )}
                          {!!message.fontes?.length && !message.erro && (
                            <details className="mt-2 text-xs text-gray-500">
                              <summary className="cursor-pointer select-none">Fontes ({message.fontes.length})</summary>
                              <ul className="mt-1 space-y-0.5">
                                {message.fontes.map((f) => (
                                  <li key={f.id} className="flex items-center gap-1.5">
                                    <FileText className="w-3 h-3 shrink-0" />
                                    <span className="font-medium">[{f.id}]</span>
                                    <span className="truncate">{f.nome.replace(/_/g, " ")}</span>
                                    {f.paginas ? <span className="shrink-0">· {f.paginas} p.</span> : null}
                                  </li>
                                ))}
                              </ul>
                            </details>
                          )}
                        </div>
                      </div>
                    ),
                  )
                )}

                {isLoading && (
                  <div className="flex gap-2 items-center text-sm text-gray-600">
                    <Loader2 className="w-4 h-4 animate-spin text-primary" />
                    Lendo o edital…
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>
            </div>

            <div className="flex-shrink-0 p-3 border-t border-gray-200 bg-white">
              <div className="flex gap-2 items-end">
                <Textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Pergunte sobre prazos, valores, elegibilidade…"
                  disabled={isLoading}
                  rows={1}
                  className="flex-1 min-h-[42px] max-h-32 resize-none text-sm"
                  aria-label="Sua pergunta sobre o edital"
                />
                <Button
                  onClick={() => void send(input)}
                  disabled={isLoading || !input.trim()}
                  className="bg-primary hover:bg-primary/90 text-white px-3 h-[42px] flex-shrink-0"
                  aria-label="Enviar pergunta"
                >
                  {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                </Button>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
