import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import {
  Bot,
  Brain,
  Check,
  Copy,
  FilePlus2,
  FileText,
  FolderKanban,
  Globe,
  Landmark,
  Library,
  Loader2,
  MessageSquarePlus,
  NotebookPen,
  Paperclip,
  Plus,
  Search,
  Send,
  StickyNote,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  User,
} from "lucide-react";
import { toast } from "sonner";
import EditalMarkdown from "@/components/EditalMarkdown";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAuth } from "@/contexts/AuthContext";
import PainelRascunho from "./PainelRascunho";
import { DialogAdicionarEdital, DialogAdicionarProjeto, DialogAdicionarWeb, DialogMemoria } from "./DialogosAssistente";
import {
  ACCEPT_DOCUMENTOS,
  addEditalFonte,
  addNota,
  addProjetoFonte,
  addWebFonte,
  createConversa,
  deleteConversa,
  deleteFonte,
  enviarFeedback,
  enviarMensagem,
  getConversa,
  listConversas,
  patchConversa,
  patchFonte,
  uploadFonte,
  type AssistenteConversa,
  type AssistenteFonte,
  type AssistenteMensagem,
  type EditalSugerido,
  type Pergunta,
  type Rascunho,
} from "@/lib/assistenteApi";

const PROMPT_ESCREVER =
  "Quero escrever um projeto com você. Me ajude a escolher o edital certo (ou use o das fontes) e conduza a escrita seção por seção.";

const SUGESTOES: Array<{ titulo: string; prompt: string; escrever?: boolean; completar?: boolean }> = [
  {
    titulo: "Encontrar o melhor edital para mim",
    prompt: "Quero encontrar o melhor edital aberto para mim. Pergunte o que precisar sobre o meu projeto.",
  },
  {
    titulo: "Tenho uma ideia de projeto",
    prompt: "Tenho uma ideia de projeto e quero saber quais editais podem financiá-la. Vou descrever: ",
    completar: true,
  },
  {
    titulo: "Escrever um projeto",
    prompt: PROMPT_ESCREVER,
    escrever: true,
  },
  {
    titulo: "Comparar editais",
    prompt: "Compare os editais das fontes desta conversa em uma tabela: prazo, valor, quem pode submeter, itens financiáveis e contrapartida.",
  },
];

const ETAPAS_CARREGANDO = [
  "Entendendo o pedido…",
  "Consultando o catálogo e as fontes…",
  "Lendo os editais…",
  "Conferindo elegibilidade e prazos…",
  "Escrevendo…",
];

function iconeFonte(tipo: AssistenteFonte["tipo"]) {
  if (tipo === "edital") return <Landmark className="w-4 h-4 text-primary shrink-0" />;
  if (tipo === "nota") return <StickyNote className="w-4 h-4 text-amber-600 shrink-0" />;
  if (tipo === "projeto") return <FolderKanban className="w-4 h-4 text-emerald-700 shrink-0" />;
  if (tipo === "web") return <Globe className="w-4 h-4 text-sky-700 shrink-0" />;
  return <FileText className="w-4 h-4 text-gray-600 shrink-0" />;
}

function descricaoFonte(f: AssistenteFonte): string {
  if (f.tipo === "edital") return "Edital do catálogo";
  if (f.tipo === "projeto") return "Projeto (Meus Projetos)";
  const palavras = f.caracteres ? ` · ~${Math.round(f.caracteres / 6).toLocaleString("pt-BR")} palavras` : "";
  if (f.tipo === "web") return `Página da web${palavras}`;
  if (f.tipo === "nota") return `Nota${palavras}`;
  return `Documento${palavras}`;
}

function formatarPrazo(prazo: string | null): string | null {
  if (!prazo) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(prazo)) {
    const [y, m, d] = prazo.split("-");
    return `${d}/${m}/${y}`;
  }
  return prazo;
}

// ---------------------------------------------------------------------------

function PainelFontes(props: {
  fontes: AssistenteFonte[];
  enviando: boolean;
  onUpload: () => void;
  onAddEdital: () => void;
  onAddProjeto: () => void;
  onAddWeb: () => void;
  onMemoria: () => void;
  onToggle: (f: AssistenteFonte) => void;
  onDelete: (f: AssistenteFonte) => void;
}) {
  const ativas = props.fontes.filter((f) => f.ativa).length;
  return (
    <div className="flex flex-col min-h-0 h-full">
      <div className="flex items-center justify-between px-3 pt-3 pb-2">
        <h2 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
          <Library className="w-4 h-4" /> Fontes
        </h2>
        <button
          onClick={props.onMemoria}
          className="inline-flex items-center gap-1 text-xs text-gray-600 hover:text-primary"
          title="O que o assistente já aprendeu sobre você"
        >
          <Brain className="w-3.5 h-3.5" /> Memória
        </button>
      </div>
      <div className="px-3 pb-2 grid grid-cols-2 gap-1.5">
        <Button variant="outline" size="sm" className="h-8 text-xs" onClick={props.onUpload} disabled={props.enviando}>
          {props.enviando ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Paperclip className="w-3.5 h-3.5 mr-1" />}
          Documento
        </Button>
        <Button variant="outline" size="sm" className="h-8 text-xs" onClick={props.onAddEdital}>
          <Landmark className="w-3.5 h-3.5 mr-1" /> Edital
        </Button>
        <Button variant="outline" size="sm" className="h-8 text-xs" onClick={props.onAddProjeto}>
          <FolderKanban className="w-3.5 h-3.5 mr-1" /> Projeto
        </Button>
        <Button variant="outline" size="sm" className="h-8 text-xs" onClick={props.onAddWeb}>
          <Globe className="w-3.5 h-3.5 mr-1" /> Web
        </Button>
      </div>
      {props.fontes.length > 0 && (
        <p className="px-3 pb-1 text-[11px] text-gray-500">
          {ativas} de {props.fontes.length} em uso
        </p>
      )}
      <div className="flex-1 overflow-y-auto px-1.5 pb-3 min-h-0">
        {props.fontes.length === 0 ? (
          <div className="mx-1.5 rounded-md border border-dashed border-border p-3 text-xs text-gray-500 leading-relaxed">
            Envie PDFs ou DOCX (projeto, Lattes, relatórios), adicione editais, seus projetos ou páginas da web. A IA lê as
            fontes marcadas inteiras e cita de onde tirou cada informação.
          </div>
        ) : (
          <ul className="space-y-0.5">
            {props.fontes.map((f, i) => (
              <li key={f.id} className="group flex items-start gap-2 rounded-md px-1.5 py-1.5 hover:bg-secondary/70 transition-colors">
                <Checkbox
                  checked={f.ativa}
                  onCheckedChange={() => props.onToggle(f)}
                  aria-label={f.ativa ? `Não usar ${f.titulo}` : `Usar ${f.titulo}`}
                  className="mt-0.5"
                />
                {iconeFonte(f.tipo)}
                <div className="min-w-0 flex-1">
                  <p className={`text-[13px] leading-snug break-words ${f.ativa ? "text-gray-900" : "text-gray-400"}`}>
                    <span className="text-[11px] font-semibold text-primary mr-1">[{i + 1}]</span>
                    {f.tipo === "edital" && f.edital_id ? (
                      <Link href={`/edital/${f.edital_id}`} className="hover:underline">
                        {f.titulo}
                      </Link>
                    ) : f.tipo === "projeto" && f.projeto_id ? (
                      <Link href={`/projetos/${f.projeto_id}`} className="hover:underline">
                        {f.titulo}
                      </Link>
                    ) : f.tipo === "web" && f.url ? (
                      <a href={f.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                        {f.titulo}
                      </a>
                    ) : (
                      f.titulo
                    )}
                  </p>
                  <p className="text-[11px] text-gray-500">{descricaoFonte(f)}</p>
                </div>
                <button
                  onClick={() => props.onDelete(f)}
                  className="lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 p-1 rounded hover:bg-gray-200 transition-opacity"
                  aria-label={`Remover ${f.titulo}`}
                  title="Remover fonte"
                >
                  <Trash2 className="w-3.5 h-3.5 text-gray-500" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function ListaConversas(props: {
  conversas: AssistenteConversa[];
  atualId: string | null;
  onNova: () => void;
  onAbrir: (id: string) => void;
  onExcluir: (c: AssistenteConversa) => void;
}) {
  return (
    <div className="flex flex-col min-h-0 h-full">
      <div className="px-3 pt-3 pb-2">
        <Button className="w-full h-9" onClick={props.onNova}>
          <MessageSquarePlus className="w-4 h-4 mr-2" /> Nova conversa
        </Button>
      </div>
      <div className="flex-1 overflow-y-auto px-1.5 pb-3 min-h-0">
        {props.conversas.length === 0 ? (
          <p className="px-2 py-2 text-xs text-gray-500">Suas conversas aparecem aqui.</p>
        ) : (
          <ul className="space-y-0.5">
            {props.conversas.map((c) => (
              <li key={c.id} className="group flex items-center gap-1">
                <button
                  onClick={() => props.onAbrir(c.id)}
                  className={`flex-1 min-w-0 text-left rounded-md px-2 py-1.5 text-sm transition-colors ${
                    c.id === props.atualId ? "bg-secondary text-primary font-medium" : "text-gray-700 hover:bg-secondary/70"
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    {c.rascunho && <FilePlus2 className="w-3.5 h-3.5 shrink-0 text-primary" aria-label="Projeto em escrita" />}
                    <span className="truncate">{c.titulo}</span>
                  </span>
                  <span className="block text-[11px] text-gray-400">
                    {new Date(c.atualizado_em).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}
                  </span>
                </button>
                <button
                  onClick={() => props.onExcluir(c)}
                  className="lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 p-1.5 rounded hover:bg-gray-200"
                  aria-label={`Excluir conversa ${c.titulo}`}
                  title="Excluir conversa"
                >
                  <Trash2 className="w-3.5 h-3.5 text-gray-500" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function CartaoEdital(props: { edital: EditalSugerido; naConversa: boolean; onAdicionar: () => void }) {
  const e = props.edital;
  const prazo = formatarPrazo(e.prazo);
  return (
    <div className="rounded-md border border-border bg-white p-3 text-sm flex flex-col gap-1.5">
      <Link href={e.pagina} className="font-semibold text-gray-900 hover:text-primary leading-snug line-clamp-2">
        {e.titulo}
      </Link>
      <p className="text-xs text-gray-600 line-clamp-1">{e.orgao || "Órgão não informado"}</p>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-600">
        {prazo && <span>Prazo: {prazo}</span>}
        <span>Abrangência: {e.abrangencia}</span>
      </div>
      {e.valor && <p className="text-xs text-gray-600 line-clamp-1">Valor: {e.valor}</p>}
      <div className="flex gap-2 mt-1">
        <Link href={e.pagina}>
          <Button size="sm" variant="outline" className="h-7 text-xs">
            Ver edital
          </Button>
        </Link>
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={props.onAdicionar} disabled={props.naConversa}>
          {props.naConversa ? (
            <>
              <Check className="w-3.5 h-3.5 mr-1" /> Nas fontes
            </>
          ) : (
            <>
              <Plus className="w-3.5 h-3.5 mr-1" /> Usar como fonte
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

/** Perguntas de esclarecimento com opções clicáveis; vira uma mensagem do usuário ao responder. */
function PerguntasCard(props: { perguntas: Pergunta[]; ativo: boolean; onResponder: (texto: string) => void }) {
  const [marcadas, setMarcadas] = useState<Record<number, string[]>>({});
  const [livres, setLivres] = useState<Record<number, string>>({});

  const alternar = (i: number, opcao: string, multipla: boolean) =>
    setMarcadas((m) => {
      const atual = m[i] || [];
      const tem = atual.includes(opcao);
      return { ...m, [i]: multipla ? (tem ? atual.filter((o) => o !== opcao) : [...atual, opcao]) : tem ? [] : [opcao] };
    });

  const respostas = props.perguntas
    .map((q, i) => {
      const partes = [...(marcadas[i] || []), (livres[i] || "").trim()].filter(Boolean);
      return partes.length ? `- ${q.pergunta} → ${partes.join("; ")}` : "";
    })
    .filter(Boolean);

  return (
    <div className="mt-3 rounded-md border border-primary/30 bg-primary/5 p-3 space-y-3">
      {props.perguntas.map((q, i) => (
        <div key={i}>
          <p className="text-sm font-medium text-gray-900 mb-1.5">{q.pergunta}</p>
          {q.opcoes.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-1.5">
              {q.opcoes.map((o) => {
                const ativo = (marcadas[i] || []).includes(o);
                return (
                  <button
                    key={o}
                    type="button"
                    disabled={!props.ativo}
                    onClick={() => alternar(i, o, q.multipla)}
                    aria-pressed={ativo}
                    className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                      ativo ? "border-primary bg-primary text-white" : "border-border bg-white text-gray-700 hover:border-primary"
                    } disabled:opacity-60`}
                  >
                    {o}
                  </button>
                );
              })}
            </div>
          )}
          {props.ativo && (
            <Input
              value={livres[i] || ""}
              onChange={(e) => setLivres((l) => ({ ...l, [i]: e.target.value }))}
              placeholder={q.opcoes.length ? "Ou responda com suas palavras…" : "Sua resposta…"}
              className="h-8 text-xs bg-white"
            />
          )}
        </div>
      ))}
      {props.ativo && (
        <Button size="sm" disabled={!respostas.length} onClick={() => props.onResponder(`Respostas:\n${respostas.join("\n")}`)}>
          <Send className="w-3.5 h-3.5 mr-1" /> Responder
        </Button>
      )}
    </div>
  );
}

function MensagemAssistente(props: {
  m: AssistenteMensagem;
  ultima: boolean;
  ocupado: boolean;
  editaisNaConversa: Set<string>;
  onAdicionarEdital: (id: string) => void;
  onSalvarNota: (m: AssistenteMensagem) => void;
  onResponder: (texto: string) => void;
  onFeedback: (m: AssistenteMensagem, valor: 1 | -1 | null, comentario?: string) => Promise<void>;
}) {
  const { m } = props;
  const [copiado, setCopiado] = useState(false);
  const [selecionados, setSelecionados] = useState(0);
  const [comentando, setComentando] = useState(false);
  const [comentario, setComentario] = useState("");
  const meta = m.metadata || {};
  const contarSelecao = () => setSelecionados((window.getSelection()?.toString() || "").trim().length);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(m.content);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1500);
    } catch {
      toast.error("Não foi possível copiar.");
    }
  };
  return (
    <div className="flex gap-3">
      <div className="w-8 h-8 rounded-md bg-secondary border border-border flex items-center justify-center shrink-0 mt-0.5">
        <Bot className="w-4 h-4 text-primary" />
      </div>
      <div className="min-w-0 flex-1">
        {!!meta.passos?.length && (
          <div className="flex flex-wrap gap-1.5 mb-2">
            {meta.passos.map((p, i) => (
              <span key={i} className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-600">
                {p.ferramenta === "pesquisar_web" || p.ferramenta === "adicionar_fonte_web" ? (
                  <Globe className="w-3 h-3" />
                ) : p.ferramenta === "lembrar" ? (
                  <Brain className="w-3 h-3" />
                ) : p.ferramenta === "escrever_secao" || p.ferramenta === "definir_estrutura" ? (
                  <FilePlus2 className="w-3 h-3" />
                ) : (
                  <Search className="w-3 h-3" />
                )}
                {p.resumo}
              </span>
            ))}
          </div>
        )}
        <div onMouseUp={contarSelecao} onKeyUp={contarSelecao}>
          <EditalMarkdown fontes={meta.fontes}>{m.content}</EditalMarkdown>
        </div>

        {!!meta.perguntas?.length && (
          <PerguntasCard perguntas={meta.perguntas} ativo={props.ultima && !props.ocupado} onResponder={props.onResponder} />
        )}

        {!!meta.editais?.length && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {meta.editais.map((e) => (
              <CartaoEdital
                key={e.id}
                edital={e}
                naConversa={props.editaisNaConversa.has(e.id)}
                onAdicionar={() => props.onAdicionarEdital(e.id)}
              />
            ))}
          </div>
        )}

        {!!meta.web?.length && (
          <details className="mt-3 text-xs text-gray-600">
            <summary className="cursor-pointer select-none inline-flex items-center gap-1">
              <Globe className="w-3.5 h-3.5" /> Resultados da web ({meta.web.length})
            </summary>
            <ul className="mt-1.5 space-y-1.5">
              {meta.web.map((w) => (
                <li key={w.url}>
                  <a href={w.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline font-medium">
                    {w.title}
                  </a>
                  <span className="block text-gray-400 truncate">{w.url}</span>
                </li>
              ))}
            </ul>
          </details>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-1">
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-gray-500" onClick={copiar}>
            {copiado ? <Check className="w-3.5 h-3.5 mr-1" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
            {copiado ? "Copiado" : "Copiar"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-gray-500"
            onClick={() => props.onSalvarNota(m)}
            title="Salva a resposta como nota nas fontes desta conversa"
          >
            <NotebookPen className="w-3.5 h-3.5 mr-1" /> Salvar como nota
          </Button>
          <button
            className={`p-1.5 rounded hover:bg-gray-100 ${m.feedback === 1 ? "text-primary" : "text-gray-400"}`}
            onClick={() => void props.onFeedback(m, m.feedback === 1 ? null : 1)}
            aria-label="Resposta útil"
            aria-pressed={m.feedback === 1}
            title="Resposta útil"
          >
            <ThumbsUp className="w-3.5 h-3.5" />
          </button>
          <button
            className={`p-1.5 rounded hover:bg-gray-100 ${m.feedback === -1 ? "text-red-600" : "text-gray-400"}`}
            onClick={() => {
              if (m.feedback === -1) void props.onFeedback(m, null);
              else setComentando(true);
            }}
            aria-label="Resposta ruim"
            aria-pressed={m.feedback === -1}
            title="Resposta ruim: conte o que melhorar"
          >
            <ThumbsDown className="w-3.5 h-3.5" />
          </button>
          <span className="ml-auto text-[11px] text-gray-400">
            {selecionados > 0 ? `${selecionados.toLocaleString("pt-BR")} caracteres selecionados` : ""}
          </span>
        </div>
        {comentando && (
          <form
            className="mt-2 flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              await props.onFeedback(m, -1, comentario.trim() || undefined);
              setComentando(false);
              setComentario("");
            }}
          >
            <Input
              autoFocus
              value={comentario}
              onChange={(e) => setComentario(e.target.value)}
              placeholder="O que faltou ou estava errado? O assistente vai lembrar."
              className="h-8 text-xs"
            />
            <Button type="submit" size="sm" className="h-8 text-xs">
              Enviar
            </Button>
            <Button type="button" size="sm" variant="ghost" className="h-8 text-xs" onClick={() => setComentando(false)}>
              Cancelar
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}

/** true em telas ≥ 1280px (o rascunho fica fixo à direita em vez de abrir num painel deslizante). */
function useTelaLarga(): boolean {
  const query = "(min-width: 1280px)";
  const [larga, setLarga] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setLarga(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return larga;
}

// ---------------------------------------------------------------------------

export default function AssistenteWorkspace(props: {
  conversaId: string | null;
  /** Troca a conversa aberta na URL (replace = não cria histórico). */
  onNavegar: (id: string | null, replace?: boolean) => void;
}) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const conversaId = props.conversaId;

  const [conversas, setConversas] = useState<AssistenteConversa[]>([]);
  const [conversa, setConversa] = useState<AssistenteConversa | null>(null);
  const [mensagens, setMensagens] = useState<AssistenteMensagem[]>([]);
  const [fontes, setFontes] = useState<AssistenteFonte[]>([]);
  const [carregandoConversa, setCarregandoConversa] = useState(false);
  const [pesquisaWeb, setPesquisaWeb] = useState(false);
  const [input, setInput] = useState("");
  const [pensando, setPensando] = useState(false);
  const [etapa, setEtapa] = useState(0);
  const [enviandoArquivo, setEnviandoArquivo] = useState(false);
  const [dialogo, setDialogo] = useState<null | "edital" | "projeto" | "web" | "memoria">(null);
  const [painelMobile, setPainelMobile] = useState<null | "fontes" | "conversas" | "rascunho">(null);
  const telaLarga = useTelaLarga();

  const fileRef = useRef<HTMLInputElement>(null);
  const fimRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  /** Conversa criada aqui mesmo (evita recarregar e piscar ao trocar a URL). */
  const criadaAgora = useRef<string | null>(null);
  /** Id da conversa atual sem depender do closure (ações encadeadas criam a conversa uma vez só). */
  const conversaAtualId = useRef<string | null>(null);
  useEffect(() => {
    conversaAtualId.current = conversa?.id ?? null;
  }, [conversa?.id]);

  const recarregarConversas = useCallback(async () => {
    try {
      setConversas(await listConversas());
    } catch {
      /* lista é secundária */
    }
  }, []);

  useEffect(() => {
    if (userId) void recarregarConversas();
  }, [userId, recarregarConversas]);

  useEffect(() => {
    if (!userId) return;
    if (!conversaId) {
      setConversa(null);
      setMensagens([]);
      setFontes([]);
      return;
    }
    if (criadaAgora.current === conversaId) return;
    let cancel = false;
    setCarregandoConversa(true);
    getConversa(conversaId)
      .then((out) => {
        if (cancel) return;
        setConversa(out.conversa);
        setMensagens(out.mensagens);
        setFontes(out.fontes);
        setPesquisaWeb(out.conversa.pesquisa_web);
      })
      .catch((e) => {
        if (cancel) return;
        toast.error(e instanceof Error ? e.message : "Não foi possível abrir a conversa.");
        props.onNavegar(null, true);
      })
      .finally(() => !cancel && setCarregandoConversa(false));
    return () => {
      cancel = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversaId, userId]);

  useEffect(() => {
    fimRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [mensagens, pensando]);

  useEffect(() => {
    if (!pensando) return;
    setEtapa(0);
    const t = setInterval(() => setEtapa((e) => Math.min(e + 1, ETAPAS_CARREGANDO.length - 1)), 6000);
    return () => clearInterval(t);
  }, [pensando]);

  const editaisNaConversa = useMemo(
    () => new Set(fontes.filter((f) => f.edital_id).map((f) => f.edital_id as string)),
    [fontes],
  );

  const atualizarConversaLocal = (c: AssistenteConversa) => {
    setConversa(c);
    setConversas((cs) => [c, ...cs.filter((x) => x.id !== c.id)]);
  };

  /** Garante uma conversa (cria na primeira ação) e devolve o id. */
  const garantirConversa = async (): Promise<string> => {
    if (conversaAtualId.current) return conversaAtualId.current;
    const nova = await createConversa({ pesquisa_web: pesquisaWeb });
    criadaAgora.current = nova.id;
    conversaAtualId.current = nova.id;
    atualizarConversaLocal(nova);
    props.onNavegar(nova.id, true);
    return nova.id;
  };

  const enviar = async (texto: string) => {
    const content = texto.trim();
    if (!content || pensando) return;
    const temp: AssistenteMensagem = {
      id: `tmp-${Date.now()}`,
      conversa_id: conversa?.id || "",
      role: "user",
      content,
      metadata: {},
      criado_em: new Date().toISOString(),
      pendente: true,
    };
    setMensagens((ms) => [...ms, temp]);
    setInput("");
    setPensando(true);
    try {
      const id = await garantirConversa();
      const out = await enviarMensagem(id, content);
      setMensagens((ms) => [...ms.filter((m) => m.id !== temp.id), out.mensagem_usuario, out.mensagem]);
      setFontes(out.fontes);
      if (out.conversa) atualizarConversaLocal(out.conversa);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao enviar.");
      // Devolve o texto ao campo para reenviar; a pergunta não foi gravada.
      setMensagens((ms) => ms.filter((m) => m.id !== temp.id));
      setInput(content);
    } finally {
      setPensando(false);
      textareaRef.current?.focus();
    }
  };

  const atualizarRascunho = async (r: Rascunho | null) => {
    const id = await garantirConversa();
    const anterior = conversa;
    if (anterior) setConversa({ ...anterior, rascunho: r });
    try {
      const row = await patchConversa(id, { rascunho: r });
      atualizarConversaLocal(row);
    } catch (e) {
      if (anterior) setConversa(anterior);
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar o rascunho.");
    }
  };

  const iniciarEscrita = async () => {
    try {
      if (!conversa?.rascunho) await atualizarRascunho({ titulo: "", secoes: [] });
      setPainelMobile("rascunho");
      await enviar(PROMPT_ESCREVER);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível iniciar.");
    }
  };

  const alternarWeb = async (v: boolean) => {
    setPesquisaWeb(v);
    if (conversa) {
      try {
        atualizarConversaLocal(await patchConversa(conversa.id, { pesquisa_web: v }));
      } catch (e) {
        setPesquisaWeb(!v);
        toast.error(e instanceof Error ? e.message : "Não foi possível alterar.");
      }
    }
  };

  const adicionarFonte = async (acao: (conversaId: string) => Promise<AssistenteFonte>, sucesso: string) => {
    try {
      const id = await garantirConversa();
      const fonte = await acao(id);
      setFontes((fs) => (fs.some((f) => f.id === fonte.id) ? fs.map((f) => (f.id === fonte.id ? fonte : f)) : [...fs, fonte]));
      toast.success(sucesso);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível adicionar a fonte.");
      throw e;
    }
  };

  const enviarArquivos = async (files: FileList | null) => {
    if (!files?.length) return;
    setEnviandoArquivo(true);
    try {
      const id = await garantirConversa();
      for (const file of Array.from(files)) {
        if (file.size > 20 * 1024 * 1024) {
          toast.error(`${file.name}: maior que 20 MB.`);
          continue;
        }
        try {
          const out = await uploadFonte(id, file);
          setFontes((fs) => [...fs, out.fonte]);
          toast.success(`“${out.fonte.titulo}” adicionado às fontes.`);
          if (out.aviso) toast.warning(out.aviso);
        } catch (e) {
          toast.error(`${file.name}: ${e instanceof Error ? e.message : "falha no envio"}`);
        }
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível criar a conversa.");
    } finally {
      setEnviandoArquivo(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const salvarNota = async (m: AssistenteMensagem) => {
    await adicionarFonte((id) => addNota(id, m.content), "Nota salva nas fontes.").catch(() => undefined);
  };

  const feedback = async (m: AssistenteMensagem, valor: 1 | -1 | null, comentario?: string) => {
    setMensagens((ms) => ms.map((x) => (x.id === m.id ? { ...x, feedback: valor } : x)));
    try {
      const out = await enviarFeedback(m.id, valor, comentario);
      if (out.memoria) toast.success("Obrigado! O assistente vai levar isso em conta.");
    } catch (e) {
      setMensagens((ms) => ms.map((x) => (x.id === m.id ? { ...x, feedback: m.feedback ?? null } : x)));
      toast.error(e instanceof Error ? e.message : "Não foi possível registrar.");
    }
  };

  const alternarFonte = async (f: AssistenteFonte) => {
    setFontes((fs) => fs.map((x) => (x.id === f.id ? { ...x, ativa: !f.ativa } : x)));
    try {
      await patchFonte(f.id, { ativa: !f.ativa });
    } catch (e) {
      setFontes((fs) => fs.map((x) => (x.id === f.id ? f : x)));
      toast.error(e instanceof Error ? e.message : "Não foi possível alterar a fonte.");
    }
  };

  const removerFonte = async (f: AssistenteFonte) => {
    if (!window.confirm(`Remover “${f.titulo}” das fontes desta conversa?`)) return;
    try {
      await deleteFonte(f.id);
      setFontes((fs) => fs.filter((x) => x.id !== f.id));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível remover.");
    }
  };

  const novaConversa = () => {
    criadaAgora.current = null;
    conversaAtualId.current = null;
    setPainelMobile(null);
    setInput("");
    props.onNavegar(null);
  };

  const abrirConversa = (id: string) => {
    criadaAgora.current = null;
    conversaAtualId.current = id;
    setPainelMobile(null);
    props.onNavegar(id);
  };

  const excluirConversa = async (c: AssistenteConversa) => {
    if (!window.confirm(`Excluir a conversa “${c.titulo}” com as fontes e mensagens? Não dá para desfazer.`)) return;
    try {
      await deleteConversa(c.id);
      setConversas((cs) => cs.filter((x) => x.id !== c.id));
      if (c.id === conversa?.id) novaConversa();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível excluir.");
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void enviar(input);
    }
  };

  const painelFontes = (
    <PainelFontes
      fontes={fontes}
      enviando={enviandoArquivo}
      onUpload={() => fileRef.current?.click()}
      onAddEdital={() => setDialogo("edital")}
      onAddProjeto={() => setDialogo("projeto")}
      onAddWeb={() => setDialogo("web")}
      onMemoria={() => setDialogo("memoria")}
      onToggle={alternarFonte}
      onDelete={removerFonte}
    />
  );
  const listaConversas = (
    <ListaConversas
      conversas={conversas}
      atualId={conversa?.id ?? null}
      onNova={novaConversa}
      onAbrir={abrirConversa}
      onExcluir={excluirConversa}
    />
  );
  const rascunho = conversa?.rascunho ?? null;
  const painelRascunho = rascunho ? (
    <PainelRascunho
      rascunho={rascunho}
      ocupado={pensando}
      onAtualizar={atualizarRascunho}
      onPedirIa={(msg) => {
        setPainelMobile(null);
        void enviar(msg);
      }}
      onFechar={() => {
        if (window.confirm("Fechar o projeto em escrita? O rascunho desta conversa será descartado.")) {
          void atualizarRascunho(null);
          setPainelMobile(null);
        }
      }}
    />
  ) : null;

  const vazio = !carregandoConversa && mensagens.length === 0;
  const ultimaAssistente = [...mensagens].reverse().find((m) => m.role === "assistant")?.id;

  return (
    <div className="flex h-full min-h-0 rounded-md border border-border bg-white overflow-hidden">
      <input
        ref={fileRef}
        type="file"
        accept={ACCEPT_DOCUMENTOS}
        multiple
        className="hidden"
        onChange={(e) => void enviarArquivos(e.target.files)}
      />

      {/* Coluna esquerda: conversas + fontes */}
      <aside className="hidden lg:flex w-60 shrink-0 flex-col border-r border-border min-h-0">
        <div className="h-[38%] min-h-0 border-b border-border">{listaConversas}</div>
        <div className="flex-1 min-h-0">{painelFontes}</div>
      </aside>

      {/* Chat */}
      <section className="flex-1 min-w-0 flex flex-col min-h-0 bg-[color:var(--background)]">
        <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-white">
          <div className="lg:hidden flex gap-1.5">
            <Button variant="outline" size="sm" className="h-8" onClick={() => setPainelMobile("conversas")}>
              Conversas
            </Button>
            <Button variant="outline" size="sm" className="h-8" onClick={() => setPainelMobile("fontes")}>
              <Library className="w-4 h-4 mr-1" /> {fontes.length || ""}
            </Button>
          </div>
          <p className="hidden lg:block text-sm font-medium text-gray-900 truncate flex-1">
            {conversa?.titulo || "Nova conversa"}
          </p>
          <div className="flex-1 lg:hidden" />
          {rascunho ? (
            !telaLarga && <Button variant="outline" size="sm" className="h-8" onClick={() => setPainelMobile("rascunho")}>
              <FilePlus2 className="w-4 h-4 mr-1" /> Projeto
            </Button>
          ) : (
            <Button size="sm" variant="outline" className="h-8" onClick={() => void iniciarEscrita()} disabled={pensando}>
              <FilePlus2 className="w-4 h-4 mr-1" /> Escrever projeto
            </Button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto min-h-0">
          <div className="mx-auto w-full max-w-3xl px-4 py-5">
            {carregandoConversa ? (
              <div className="flex items-center gap-2 text-sm text-gray-500 py-10 justify-center">
                <Loader2 className="w-4 h-4 animate-spin" /> Abrindo conversa…
              </div>
            ) : vazio ? (
              <div className="py-4 md:py-8">
                <div className="w-11 h-11 rounded-md bg-primary flex items-center justify-center mb-4">
                  <Bot className="w-6 h-6 text-white" />
                </div>
                <h2 className="text-xl md:text-2xl font-bold text-gray-900 mb-2">Assistente de editais</h2>
                <p className="text-gray-600 mb-5 max-w-xl text-sm md:text-base">
                  Conte o que você quer financiar. A IA pergunta o que faltar, procura no catálogo, lê os editais inteiros,
                  confere se você é elegível e escreve o projeto com você — usando seus documentos, projetos e a web. Ela
                  aprende com cada conversa.
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {SUGESTOES.map((s) => (
                    <button
                      key={s.titulo}
                      onClick={() => {
                        if (s.escrever) void iniciarEscrita();
                        else if (s.completar) {
                          setInput(s.prompt);
                          textareaRef.current?.focus();
                        } else void enviar(s.prompt);
                      }}
                      className="text-left rounded-md border border-border bg-white px-4 py-3 hover:border-primary hover:bg-secondary/60 transition-colors"
                    >
                      <span className="block text-sm font-semibold text-gray-900">{s.titulo}</span>
                      <span className="block text-xs text-gray-500 mt-0.5 line-clamp-2">{s.prompt}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {mensagens.map((m) =>
                  m.role === "user" ? (
                    <div key={m.id} className="flex gap-3 justify-end">
                      <div
                        className={`max-w-[85%] rounded-2xl rounded-br-sm px-4 py-2.5 bg-primary text-white text-sm whitespace-pre-wrap break-words ${
                          m.pendente ? "opacity-80" : ""
                        }`}
                      >
                        {m.content}
                      </div>
                      <div className="w-8 h-8 rounded-md bg-gray-400 flex items-center justify-center shrink-0 mt-0.5">
                        <User className="w-4 h-4 text-white" />
                      </div>
                    </div>
                  ) : (
                    <MensagemAssistente
                      key={m.id}
                      m={m}
                      ultima={m.id === ultimaAssistente && mensagens[mensagens.length - 1]?.id === m.id}
                      ocupado={pensando}
                      editaisNaConversa={editaisNaConversa}
                      onAdicionarEdital={(id) =>
                        void adicionarFonte((c) => addEditalFonte(c, id), "Edital adicionado às fontes.").catch(() => undefined)
                      }
                      onSalvarNota={salvarNota}
                      onResponder={(t) => void enviar(t)}
                      onFeedback={feedback}
                    />
                  ),
                )}
                {pensando && (
                  <div className="flex gap-3 items-center text-sm text-gray-600" role="status" aria-live="polite">
                    <div className="w-8 h-8 rounded-md bg-secondary border border-border flex items-center justify-center shrink-0">
                      <Loader2 className="w-4 h-4 animate-spin text-primary" />
                    </div>
                    {ETAPAS_CARREGANDO[etapa]}
                  </div>
                )}
                <div ref={fimRef} />
              </div>
            )}
          </div>
        </div>

        {/* Composer */}
        <div className="border-t border-border bg-white">
          <div className="mx-auto w-full max-w-3xl px-4 py-3">
            <div className="rounded-lg border border-border bg-white focus-within:border-primary transition-colors">
              <Textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Descreva seu projeto, peça editais ou um texto para a proposta…"
                rows={2}
                disabled={pensando}
                className="border-0 shadow-none focus-visible:ring-0 resize-none min-h-[52px] max-h-48 text-sm"
                aria-label="Mensagem para o assistente"
              />
              <div className="flex items-center gap-2 px-2 pb-2">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2 text-gray-600"
                  onClick={() => fileRef.current?.click()}
                  disabled={enviandoArquivo}
                  title="Enviar documento (PDF, DOCX, TXT)"
                >
                  {enviandoArquivo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
                  <span className="ml-1.5 hidden sm:inline">Documento</span>
                </Button>
                <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer select-none px-1">
                  <Switch checked={pesquisaWeb} onCheckedChange={(v) => void alternarWeb(v)} aria-label="Pesquisa na web" />
                  <Globe className={`w-4 h-4 ${pesquisaWeb ? "text-primary" : ""}`} />
                  <span className="hidden sm:inline">Pesquisa na web</span>
                </label>
                <div className="flex-1" />
                {fontes.some((f) => f.ativa) && (
                  <span className="hidden md:inline text-[11px] text-gray-400">
                    {fontes.filter((f) => f.ativa).length} fonte(s) em uso
                  </span>
                )}
                <Button size="sm" className="h-8" onClick={() => void enviar(input)} disabled={pensando || !input.trim()} aria-label="Enviar">
                  {pensando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                </Button>
              </div>
            </div>
            <p className="mt-1.5 text-[11px] text-gray-400 text-center">
              A IA pode errar. Confira prazos, valores e elegibilidade no edital oficial antes de submeter.
            </p>
          </div>
        </div>
      </section>

      {/* Coluna direita: projeto em escrita */}
      {painelRascunho && telaLarga && <aside className="flex w-[360px] shrink-0 flex-col border-l border-border min-h-0">{painelRascunho}</aside>}

      <Sheet open={painelMobile === "fontes" || painelMobile === "conversas"} onOpenChange={(v) => !v && setPainelMobile(null)}>
        <SheetContent side="left" className="p-0 w-[85vw] max-w-sm flex flex-col">
          <SheetHeader className="px-4 pt-4 pb-0">
            <SheetTitle>{painelMobile === "fontes" ? "Fontes da conversa" : "Conversas"}</SheetTitle>
          </SheetHeader>
          <div className="flex-1 min-h-0">{painelMobile === "fontes" ? painelFontes : listaConversas}</div>
        </SheetContent>
      </Sheet>
      <Sheet open={painelMobile === "rascunho" && !!painelRascunho && !telaLarga} onOpenChange={(v) => !v && setPainelMobile(null)}>
        <SheetContent side="right" className="p-0 w-[92vw] sm:max-w-md flex flex-col">
          <SheetHeader className="sr-only">
            <SheetTitle>Projeto em escrita</SheetTitle>
          </SheetHeader>
          <div className="flex-1 min-h-0">{painelRascunho}</div>
        </SheetContent>
      </Sheet>

      <DialogAdicionarEdital
        open={dialogo === "edital"}
        onOpenChange={(v) => setDialogo(v ? "edital" : null)}
        onEscolher={(id) => adicionarFonte((c) => addEditalFonte(c, id), "Edital adicionado às fontes.")}
      />
      <DialogAdicionarProjeto
        open={dialogo === "projeto"}
        onOpenChange={(v) => setDialogo(v ? "projeto" : null)}
        onEscolher={(id) => adicionarFonte((c) => addProjetoFonte(c, id), "Projeto adicionado às fontes.")}
      />
      <DialogAdicionarWeb
        open={dialogo === "web"}
        onOpenChange={(v) => setDialogo(v ? "web" : null)}
        onEscolher={(url) =>
          adicionarFonte(async (c) => {
            const out = await addWebFonte(c, url);
            if (out.aviso) toast.warning(out.aviso);
            return out.fonte;
          }, "Página adicionada às fontes.")
        }
      />
      <DialogMemoria open={dialogo === "memoria"} onOpenChange={(v) => setDialogo(v ? "memoria" : null)} />
    </div>
  );
}
