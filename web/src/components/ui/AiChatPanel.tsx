import { useCallback, useEffect, useRef, useState } from "react";
import { Bot, Loader2, Mic, MicOff, Paperclip, RotateCcw, Send, User } from "lucide-react";
import { useSettings } from "../../context/SettingsContext";
import { readFileAsText, type AiChatMessage } from "../../services/aiAssistant";

interface AiChatPanelProps {
  title?: string;
  placeholder?: string;
  demoBadge?: boolean;
  onSend: (messages: AiChatMessage[], fileTexts: string[]) => Promise<string>;
  onResult?: (result: unknown) => void;
  onUndo?: () => void;
  canUndo?: boolean;
}

export function AiChatPanel({
  title = "ИИ-помощник",
  placeholder = "Опишите данные или задайте вопрос…",
  demoBadge,
  onSend,
  onUndo,
  canUndo = false,
}: AiChatPanelProps) {
  const { aiApiKey } = useSettings();
  const showDemo = demoBadge ?? !aiApiKey;
  const [messages, setMessages] = useState<AiChatMessage[]>([
    { role: "assistant", content: placeholder },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [attachedFiles, setAttachedFiles] = useState<File[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const listeningRef = useRef(false);
  const manualStopRef = useRef(false);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    return () => {
      manualStopRef.current = true;
      listeningRef.current = false;
      recognitionRef.current?.stop();
    };
  }, []);

  const sendMessage = useCallback(
    async (text: string, files: File[] = []) => {
      const trimmed = text.trim();
      if (!trimmed && files.length === 0) return;

      const fileNames = files.map((f) => f.name);
      const userMsg: AiChatMessage = {
        role: "user",
        content: trimmed || `(прикреплено ${fileNames.length} файл(ов))`,
        files: fileNames.length > 0 ? fileNames : undefined,
      };
      const nextMessages = [...messages, userMsg];
      setMessages(nextMessages);
      setInput("");
      setAttachedFiles([]);
      setLoading(true);

      try {
        const fileTexts = await Promise.all(files.map(readFileAsText));
        const reply = await onSend(nextMessages, fileTexts);
        setMessages((prev) => [...prev, { role: "assistant", content: reply }]);
      } catch (e) {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: `Ошибка: ${e instanceof Error ? e.message : "не удалось обработать запрос"}`,
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [messages, onSend],
  );

  const toggleMic = () => {
    if (listening) {
      manualStopRef.current = true;
      listeningRef.current = false;
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const SR = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!SR) {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "Браузер не поддерживает распознавание речи." },
      ]);
      return;
    }
    manualStopRef.current = false;
    listeningRef.current = true;
    const rec = new SR();
    rec.lang = "ru-RU";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (ev) => {
      let finalText = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const result = ev.results[i];
        if (result?.isFinal) {
          finalText += result[0]?.transcript ?? "";
        }
      }
      if (!finalText.trim()) return;
      setInput((prev) => (prev ? `${prev} ${finalText.trim()}` : finalText.trim()));
    };
    rec.onend = () => {
      if (manualStopRef.current || !listeningRef.current) {
        setListening(false);
        listeningRef.current = false;
        return;
      }
      try {
        rec.start();
      } catch {
        setListening(false);
        listeningRef.current = false;
      }
    };
    rec.onerror = (ev) => {
      if (manualStopRef.current || !listeningRef.current) return;
      if (ev.error === "no-speech" || ev.error === "aborted") {
        try {
          rec.start();
        } catch {
          setListening(false);
          listeningRef.current = false;
        }
        return;
      }
      setListening(false);
      listeningRef.current = false;
    };
    recognitionRef.current = rec;
    rec.start();
    setListening(true);
  };

  return (
    <section className="rounded-xl border border-cyan-500/20 bg-slate-950/40" aria-label={title}>
      <div className="flex items-center gap-2 border-b border-slate-800 px-4 py-3">
        <Bot className="h-5 w-5 text-cyan-400" />
        <h3 className="text-sm font-semibold text-slate-200">{title}</h3>
        <div className="ml-auto flex items-center gap-2">
          {showDemo && (
            <span className="rounded-md bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-300">
              демо
            </span>
          )}
          {onUndo && (
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo || loading}
              className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1 text-[11px] text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300 disabled:opacity-30"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Отменить
            </button>
          )}
        </div>
      </div>
      <div ref={listRef} className="max-h-56 space-y-3 overflow-y-auto px-4 py-3">
        {messages.map((m, i) => (
          <div
            key={i}
            className={`flex gap-2 ${m.role === "user" ? "justify-end" : "justify-start"}`}
          >
            {m.role === "assistant" && <Bot className="mt-1 h-4 w-4 shrink-0 text-cyan-500" />}
            <div
              className={`max-w-[85%] rounded-xl px-3 py-2 text-sm ${
                m.role === "user"
                  ? "bg-cyan-500/15 text-cyan-100"
                  : "bg-slate-800/80 text-slate-300"
              }`}
            >
              <p className="whitespace-pre-wrap">{m.content}</p>
              {m.files?.length ? (
                <p className="mt-1 text-xs text-slate-500">📎 {m.files.join(", ")}</p>
              ) : null}
            </div>
            {m.role === "user" && <User className="mt-1 h-4 w-4 shrink-0 text-slate-500" />}
          </div>
        ))}
        {loading && (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Думаю…
          </div>
        )}
      </div>
      {attachedFiles.length > 0 && (
        <div className="flex flex-wrap gap-2 px-4 pb-2">
          {attachedFiles.map((f) => (
            <span key={f.name} className="rounded-md bg-slate-800 px-2 py-1 text-xs text-slate-400">
              {f.name}
            </span>
          ))}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input, attachedFiles);
        }}
        className="flex items-end gap-2 border-t border-slate-800 p-3"
      >
        <input
          ref={fileRef}
          type="file"
          multiple
          className="hidden"
          accept=".pdf,.csv,.txt,.json,.doc,.docx,.xls,.xlsx,.xlsm,image/*"
          onChange={(e) => {
            setAttachedFiles((prev) => [...prev, ...Array.from(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="shrink-0 rounded-lg p-2.5 text-slate-500 hover:bg-slate-800 hover:text-cyan-400"
          aria-label="Прикрепить файл"
        >
          <Paperclip className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={toggleMic}
          className={`shrink-0 rounded-lg p-2.5 ${
            listening ? "bg-rose-500/20 text-rose-400" : "text-slate-500 hover:bg-slate-800 hover:text-cyan-400"
          }`}
          aria-label="Голосовой ввод"
        >
          {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
        </button>
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Введите сообщение…"
          rows={1}
          className="min-h-[42px] flex-1 resize-none rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-sm text-slate-200 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void sendMessage(input, attachedFiles);
            }
          }}
        />
        <button
          type="submit"
          disabled={loading || (!input.trim() && attachedFiles.length === 0)}
          className="shrink-0 rounded-lg bg-cyan-500/20 p-2.5 text-cyan-400 hover:bg-cyan-500/30 disabled:opacity-40"
        >
          <Send className="h-5 w-5" />
        </button>
      </form>
    </section>
  );
}
