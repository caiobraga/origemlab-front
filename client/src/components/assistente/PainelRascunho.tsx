import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FilePlus2,
  FolderPlus,
  Landmark,
  Loader2,
  PenLine,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { useActiveEmpresa } from "@/contexts/ActiveEmpresaProvider";
import { createProjeto, createPropostaFromProjeto, updateProjeto } from "@/lib/projetosApi";
import { rascunhoParaMarkdown, type Rascunho, type RascunhoSecao } from "@/lib/assistenteApi";
import { baixarDocx, baixarMarkdown, baixarPdf } from "@/lib/exportarProjeto";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const STATUS_LABEL: Record<RascunhoSecao["status"], string> = {
  pendente: "Pendente",
  escrita: "Escrita",
  revisada: "Revisada",
};

function contagem(sec: RascunhoSecao) {
  const n = sec.texto.length;
  const lim = sec.limite_caracteres || null;
  const passou = lim ? n > lim : false;
  return { n, lim, passou };
}

/** Conteúdo de Meus Projetos a partir das seções (campo indicado pela IA; o resto vai no texto completo). */
function conteudoDoRascunho(r: Rascunho): Record<string, unknown> {
  const conteudo: Record<string, unknown> = {};
  for (const s of r.secoes) {
    if (!s.campo || !s.texto.trim()) continue;
    conteudo[s.campo] = conteudo[s.campo] ? `${conteudo[s.campo]}\n\n${s.texto.trim()}` : s.texto.trim();
  }
  conteudo.texto_completo = rascunhoParaMarkdown(r);
  return conteudo;
}

function SecaoItem(props: {
  sec: RascunhoSecao;
  indice: number;
  onSalvar: (texto: string) => void;
  onPedirIa: (instrucao: string) => void;
  ocupado: boolean;
}) {
  const { sec } = props;
  const [aberta, setAberta] = useState(props.indice < 2);
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(sec.texto);
  const [instrucao, setInstrucao] = useState("");
  const [copiado, setCopiado] = useState(false);
  const { n, lim, passou } = contagem(editando ? { ...sec, texto } : sec);

  useEffect(() => {
    if (!editando) setTexto(sec.texto);
  }, [sec.texto, editando]);

  return (
    <li className="rounded-md border border-border bg-white">
      <button
        className="w-full flex items-start gap-2 px-3 py-2.5 text-left"
        onClick={() => setAberta((v) => !v)}
        aria-expanded={aberta}
      >
        {aberta ? <ChevronDown className="w-4 h-4 mt-0.5 shrink-0" /> : <ChevronRight className="w-4 h-4 mt-0.5 shrink-0" />}
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-gray-900 leading-snug">
            {props.indice + 1}. {sec.titulo}
          </span>
          <span className="flex flex-wrap gap-x-2 text-[11px] text-gray-500">
            <span
              className={
                sec.status === "pendente" ? "text-amber-700" : sec.status === "revisada" ? "text-primary" : "text-green-700"
              }
            >
              {STATUS_LABEL[sec.status]}
            </span>
            <span className={passou ? "text-red-600 font-medium" : ""}>
              {n.toLocaleString("pt-BR")}
              {lim ? ` / ${lim.toLocaleString("pt-BR")}` : ""} caracteres
            </span>
          </span>
        </span>
      </button>
      {aberta && (
        <div className="px-3 pb-3 space-y-2">
          {sec.orientacao && <p className="text-xs text-gray-500 italic">{sec.orientacao}</p>}
          {editando ? (
            <>
              <Textarea
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                rows={10}
                className="text-sm"
                aria-label={`Texto da seção ${sec.titulo}`}
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    props.onSalvar(texto);
                    setEditando(false);
                  }}
                >
                  <Check className="w-3.5 h-3.5 mr-1" /> Salvar
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setTexto(sec.texto);
                    setEditando(false);
                  }}
                >
                  Cancelar
                </Button>
              </div>
            </>
          ) : sec.texto.trim() ? (
            <div className="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed max-h-72 overflow-y-auto pr-1">
              {sec.texto}
            </div>
          ) : (
            <p className="text-sm text-gray-400">Ainda não escrita.</p>
          )}
          {!editando && (
            <div className="flex flex-wrap gap-1">
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setEditando(true)}>
                <PenLine className="w-3.5 h-3.5 mr-1" /> Editar
              </Button>
              {sec.texto.trim() && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs"
                  onClick={async () => {
                    await navigator.clipboard.writeText(sec.texto).catch(() => undefined);
                    setCopiado(true);
                    setTimeout(() => setCopiado(false), 1500);
                  }}
                >
                  {copiado ? <Check className="w-3.5 h-3.5 mr-1" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
                  Copiar
                </Button>
              )}
            </div>
          )}
          {!editando && (
            <form
              className="flex gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                const extra = instrucao.trim();
                props.onPedirIa(
                  sec.texto.trim()
                    ? `Reescreva a seção "${sec.titulo}"${extra ? `: ${extra}` : " melhorando clareza e aderência aos critérios do edital"}.`
                    : `Escreva a seção "${sec.titulo}"${extra ? `. ${extra}` : ""}.`,
                );
                setInstrucao("");
              }}
            >
              <Input
                value={instrucao}
                onChange={(e) => setInstrucao(e.target.value)}
                placeholder={sec.texto.trim() ? "Ex.: mais curto, citar a parceria…" : "Instruções (opcional)"}
                className="h-8 text-xs"
                disabled={props.ocupado}
              />
              <Button type="submit" size="sm" className="h-8 text-xs shrink-0" disabled={props.ocupado}>
                <Sparkles className="w-3.5 h-3.5 mr-1" /> {sec.texto.trim() ? "Reescrever" : "Escrever"}
              </Button>
            </form>
          )}
        </div>
      )}
    </li>
  );
}

export default function PainelRascunho(props: {
  rascunho: Rascunho;
  ocupado: boolean;
  onAtualizar: (r: Rascunho) => Promise<void>;
  onPedirIa: (mensagem: string) => void;
  onFechar?: () => void;
}) {
  const r = props.rascunho;
  const { user } = useAuth();
  const { activeEmpresaId } = useActiveEmpresa();
  const [, setLocation] = useLocation();
  const [salvando, setSalvando] = useState<null | "projeto" | "proposta">(null);
  const [baixando, setBaixando] = useState(false);

  /** Baixa com o título atual (mesmo que a edição do título ainda não tenha sido salva). */
  const baixar = async (formato: "docx" | "pdf" | "md") => {
    const atual = { ...r, titulo: titulo.trim() || r.titulo };
    setBaixando(true);
    try {
      if (formato === "docx") await baixarDocx(atual);
      else if (formato === "pdf") baixarPdf(atual);
      else baixarMarkdown(atual, rascunhoParaMarkdown(atual));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível gerar o arquivo.");
    } finally {
      setBaixando(false);
    }
  };
  const [titulo, setTitulo] = useState(r.titulo);
  const tituloTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => setTitulo(r.titulo), [r.titulo]);

  const escritas = r.secoes.filter((s) => s.texto.trim()).length;
  const pendentesTotal = r.secoes.length - escritas;

  const salvarSecao = (id: string, texto: string) =>
    props.onAtualizar({
      ...r,
      secoes: r.secoes.map((s) =>
        s.id === id ? { ...s, texto, status: texto.trim() ? (s.texto.trim() ? "revisada" : "escrita") : "pendente" } : s,
      ),
    });

  const salvarProjeto = async (): Promise<string | null> => {
    if (!r.titulo.trim() && !titulo.trim()) {
      toast.error("Dê um título ao projeto antes de salvar.");
      return null;
    }
    const conteudo = conteudoDoRascunho(r);
    const resumo = String(conteudo.resumo_executivo || "").slice(0, 4000) || null;
    try {
      if (r.projeto_id) {
        await updateProjeto(r.projeto_id, { titulo: titulo.trim() || r.titulo, resumo, conteudo });
        return r.projeto_id;
      }
      const projeto = await createProjeto({
        titulo: titulo.trim() || r.titulo,
        resumo,
        conteudo,
        empresa_id: activeEmpresaId || null,
      });
      await props.onAtualizar({ ...r, titulo: titulo.trim() || r.titulo, projeto_id: projeto.id });
      return projeto.id;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar o projeto.");
      return null;
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-secondary/40">
      <div className="px-4 pt-4 pb-3 border-b border-border bg-white">
        <div className="flex items-center gap-2 mb-2">
          <FilePlus2 className="w-4 h-4 text-primary" />
          <h2 className="text-sm font-semibold text-gray-900 flex-1">Projeto em escrita</h2>
          {props.onFechar && (
            <button onClick={props.onFechar} className="p-1 rounded hover:bg-gray-100" aria-label="Fechar painel do projeto">
              <X className="w-4 h-4 text-gray-500" />
            </button>
          )}
        </div>
        <Input
          value={titulo}
          onChange={(e) => {
            const v = e.target.value;
            setTitulo(v);
            if (tituloTimer.current) clearTimeout(tituloTimer.current);
            tituloTimer.current = setTimeout(() => void props.onAtualizar({ ...r, titulo: v }), 800);
          }}
          placeholder="Título do projeto"
          className="h-8 text-sm font-medium"
          aria-label="Título do projeto"
        />
        {r.edital_id ? (
          <Link href={`/edital/${r.edital_id}`} className="mt-2 flex items-center gap-1.5 text-xs text-primary hover:underline">
            <Landmark className="w-3.5 h-3.5" /> {r.edital_titulo || "Edital alvo"}
          </Link>
        ) : (
          <p className="mt-2 text-xs text-gray-500">Sem edital alvo: peça ao assistente para escolher um.</p>
        )}
        {r.secoes.length > 0 && (
          <div className="mt-3">
            <div className="h-1.5 rounded-full bg-gray-200 overflow-hidden">
              <div className="h-full bg-primary transition-all" style={{ width: `${(escritas / r.secoes.length) * 100}%` }} />
            </div>
            <p className="mt-1 text-[11px] text-gray-500">
              {escritas} de {r.secoes.length} seções escritas
            </p>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto min-h-0 p-3">
        {r.secoes.length === 0 ? (
          <div className="rounded-md border border-dashed border-border bg-white p-4 text-sm text-gray-600 space-y-3">
            <p>O assistente vai montar a estrutura conforme o edital escolhido e escrever as seções com você.</p>
            <Button size="sm" onClick={() => props.onPedirIa("Monte a estrutura do projeto conforme o edital alvo e comece pelas seções mais importantes.")} disabled={props.ocupado}>
              <Sparkles className="w-3.5 h-3.5 mr-1" /> Montar estrutura
            </Button>
          </div>
        ) : (
          <ul className="space-y-2">
            {r.secoes.map((sec, i) => (
              <SecaoItem
                key={sec.id}
                sec={sec}
                indice={i}
                ocupado={props.ocupado}
                onSalvar={(texto) => void salvarSecao(sec.id, texto)}
                onPedirIa={props.onPedirIa}
              />
            ))}
          </ul>
        )}
      </div>

      {r.secoes.length > 0 && (
        <div className="border-t border-border bg-white p-3 space-y-2">
          {pendentesTotal === 0 && (
            <div className="rounded-md border border-green-200 bg-green-50 p-2.5">
              <p className="text-xs font-medium text-green-900 mb-2">Projeto pronto: baixe para revisar e enviar.</p>
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" className="h-8" disabled={baixando} onClick={() => void baixar("docx")}>
                  <Download className="w-3.5 h-3.5 mr-1" /> Word
                </Button>
                <Button size="sm" variant="outline" className="h-8 bg-white" disabled={baixando} onClick={() => void baixar("pdf")}>
                  <Download className="w-3.5 h-3.5 mr-1" /> PDF
                </Button>
              </div>
            </div>
          )}
          {pendentesTotal > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="w-full"
              disabled={props.ocupado}
              onClick={() => props.onPedirIa("Continue escrevendo as próximas seções pendentes do projeto.")}
            >
              <Sparkles className="w-3.5 h-3.5 mr-1" /> Continuar escrevendo ({pendentesTotal} pendentes)
            </Button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                await navigator.clipboard.writeText(rascunhoParaMarkdown(r)).catch(() => undefined);
                toast.success("Projeto copiado.");
              }}
            >
              <Copy className="w-3.5 h-3.5 mr-1" /> Copiar tudo
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="ghost" disabled={baixando}>
                  {baixando ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Download className="w-3.5 h-3.5 mr-1" />}
                  Baixar
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => void baixar("docx")}>Word (.docx)</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void baixar("pdf")}>PDF</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void baixar("md")}>Markdown (.md)</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="w-full"
            disabled={!!salvando}
            onClick={async () => {
              setSalvando("projeto");
              const id = await salvarProjeto();
              setSalvando(null);
              if (id) toast.success(r.projeto_id ? "Projeto atualizado em Meus Projetos." : "Projeto salvo em Meus Projetos.");
            }}
          >
            {salvando === "projeto" ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <FolderPlus className="w-3.5 h-3.5 mr-1" />}
            {r.projeto_id ? "Atualizar em Meus Projetos" : "Salvar em Meus Projetos"}
          </Button>
          {r.edital_id && (
            <Button
              size="sm"
              className="w-full"
              disabled={!!salvando}
              onClick={async () => {
                if (!user) return;
                if (r.proposta_id) {
                  setLocation(`/propostas/${r.proposta_id}`);
                  return;
                }
                setSalvando("proposta");
                try {
                  const projetoId = await salvarProjeto();
                  if (!projetoId) return;
                  const { proposta } = await createPropostaFromProjeto({
                    projeto: { id: projetoId, titulo: titulo || r.titulo, conteudo: conteudoDoRascunho(r), resumo: null } as any,
                    editalId: r.edital_id!,
                    userId: user.id,
                  });
                  await props.onAtualizar({ ...r, projeto_id: projetoId, proposta_id: proposta.id });
                  setLocation(`/propostas/${proposta.id}`);
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Não foi possível criar a proposta.");
                } finally {
                  setSalvando(null);
                }
              }}
            >
              {salvando === "proposta" ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <FilePlus2 className="w-3.5 h-3.5 mr-1" />}
              {r.proposta_id ? "Abrir proposta no editor" : "Criar proposta no editor"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
