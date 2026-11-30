import { useEffect, useState } from "react";
import { Brain, FolderKanban, Globe, Landmark, Link2, Loader2, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiFetch } from "@/lib/backendApi";
import { fetchProjetos, type Projeto } from "@/lib/projetosApi";
import { useActiveEmpresa } from "@/contexts/ActiveEmpresaProvider";
import {
  addMemoria,
  buscarWeb,
  deleteMemoria,
  listMemoria,
  type Memoria,
  type WebHit,
} from "@/lib/assistenteApi";

type DialogBase = { open: boolean; onOpenChange: (v: boolean) => void };

function ListaEscolha<T extends { id: string }>(props: {
  rows: T[];
  loading: boolean;
  vazio: string;
  icon: React.ReactNode;
  titulo: (r: T) => string;
  subtitulo: (r: T) => string;
  onEscolher: (r: T) => Promise<void>;
}) {
  const [adicionando, setAdicionando] = useState<string | null>(null);
  if (props.loading) {
    return (
      <div className="flex items-center gap-2 px-2 py-4 text-sm text-gray-500">
        <Loader2 className="w-4 h-4 animate-spin" /> Carregando…
      </div>
    );
  }
  if (!props.rows.length) return <p className="px-2 py-4 text-sm text-gray-500">{props.vazio}</p>;
  return (
    <ul>
      {props.rows.map((r) => (
        <li key={r.id}>
          <button
            disabled={!!adicionando}
            onClick={async () => {
              setAdicionando(r.id);
              try {
                await props.onEscolher(r);
              } finally {
                setAdicionando(null);
              }
            }}
            className="w-full text-left px-2 py-2 rounded-md hover:bg-secondary flex items-start gap-2"
          >
            {adicionando === r.id ? <Loader2 className="w-4 h-4 mt-0.5 animate-spin text-primary shrink-0" /> : props.icon}
            <span className="min-w-0">
              <span className="block text-sm text-gray-900 line-clamp-2">{props.titulo(r)}</span>
              <span className="block text-xs text-gray-500 line-clamp-1">{props.subtitulo(r)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function DialogAdicionarEdital(props: DialogBase & { onEscolher: (id: string) => Promise<void> }) {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Array<{ id: string; titulo: string; orgao?: string | null; fonte?: string | null }>>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!props.open) return;
    const termo = q.trim();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const out = await apiFetch<{ rows: any[] }>(
          `/api/editais?limit=20&ativo=dashboard${termo ? `&q=${encodeURIComponent(termo)}` : ""}`,
          { method: "GET" },
        );
        setRows(out.rows || []);
      } catch {
        setRows([]);
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q, props.open]);

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Adicionar edital como fonte</DialogTitle>
          <DialogDescription>A IA vai ler o edital inteiro (com anexos) nesta conversa.</DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por título, órgão ou número…" className="pl-9" autoFocus />
        </div>
        <div className="max-h-80 overflow-y-auto -mx-2">
          <ListaEscolha
            rows={rows}
            loading={loading}
            vazio="Nenhum edital aberto encontrado."
            icon={<Landmark className="w-4 h-4 mt-0.5 text-primary shrink-0" />}
            titulo={(r) => r.titulo}
            subtitulo={(r) => [r.orgao, r.fonte].filter(Boolean).join(" · ")}
            onEscolher={async (r) => {
              await props.onEscolher(r.id);
              props.onOpenChange(false);
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function DialogAdicionarProjeto(props: DialogBase & { onEscolher: (id: string) => Promise<void> }) {
  const { activeEmpresaId } = useActiveEmpresa();
  const [rows, setRows] = useState<Projeto[]>([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!props.open) return;
    setLoading(true);
    fetchProjetos(activeEmpresaId || undefined)
      .then(setRows)
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, [props.open, activeEmpresaId]);
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Usar um projeto como fonte</DialogTitle>
          <DialogDescription>O assistente lê a versão atual do projeto de Meus Projetos.</DialogDescription>
        </DialogHeader>
        <div className="max-h-80 overflow-y-auto -mx-2">
          <ListaEscolha
            rows={rows}
            loading={loading}
            vazio="Você ainda não tem projetos em Meus Projetos."
            icon={<FolderKanban className="w-4 h-4 mt-0.5 text-primary shrink-0" />}
            titulo={(r) => r.titulo}
            subtitulo={(r) => String(r.resumo || "").slice(0, 120) || "Sem resumo"}
            onEscolher={async (r) => {
              await props.onEscolher(r.id);
              props.onOpenChange(false);
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function DialogAdicionarWeb(props: DialogBase & { onEscolher: (url: string) => Promise<void> }) {
  const [q, setQ] = useState("");
  const [url, setUrl] = useState("");
  const [rows, setRows] = useState<Array<WebHit & { id: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [buscou, setBuscou] = useState(false);
  const [enviandoUrl, setEnviandoUrl] = useState(false);

  const buscar = async () => {
    const termo = q.trim();
    if (!termo) return;
    setLoading(true);
    setBuscou(true);
    try {
      const hits = await buscarWeb(termo);
      setRows(hits.map((h) => ({ ...h, id: h.url })));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Busca indisponível.");
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Adicionar fonte da web</DialogTitle>
          <DialogDescription>
            Pesquise no Google e escolha uma página ou cole um link (sites, PDFs de editais, regulamentos). O assistente lê a
            página inteira.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void buscar();
          }}
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ex.: chamada FAPES bioeconomia 2026" className="pl-9" autoFocus />
          </div>
          <Button type="submit" disabled={loading || !q.trim()}>
            Pesquisar
          </Button>
        </form>
        <div className="max-h-72 overflow-y-auto -mx-2">
          {buscou || loading ? (
            <ListaEscolha
              rows={rows}
              loading={loading}
              vazio="Nada encontrado."
              icon={<Globe className="w-4 h-4 mt-0.5 text-primary shrink-0" />}
              titulo={(r) => r.title}
              subtitulo={(r) => r.url}
              onEscolher={async (r) => {
                await props.onEscolher(r.url);
              }}
            />
          ) : null}
        </div>
        <form
          className="flex gap-2 border-t border-border pt-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!url.trim()) return;
            setEnviandoUrl(true);
            try {
              await props.onEscolher(url.trim());
              setUrl("");
            } finally {
              setEnviandoUrl(false);
            }
          }}
        >
          <div className="relative flex-1">
            <Link2 className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" className="pl-9" type="url" />
          </div>
          <Button type="submit" variant="outline" disabled={enviandoUrl || !url.trim()}>
            {enviandoUrl ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4 mr-1" />} Adicionar link
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const ORIGEM_LABEL: Record<Memoria["origem"], string> = {
  ia: "Aprendido na conversa",
  feedback: "Do seu feedback",
  usuario: "Você adicionou",
};

export function DialogMemoria(props: DialogBase) {
  const [rows, setRows] = useState<Memoria[]>([]);
  const [loading, setLoading] = useState(false);
  const [novo, setNovo] = useState("");

  useEffect(() => {
    if (!props.open) return;
    setLoading(true);
    listMemoria()
      .then(setRows)
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, [props.open]);

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Brain className="w-5 h-5 text-primary" /> Memória do assistente
          </DialogTitle>
          <DialogDescription>
            O que o assistente aprendeu com você e usa em todas as conversas para recomendar e escrever melhor. Apague o que
            não estiver certo.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const t = novo.trim();
            if (!t) return;
            try {
              const row = await addMemoria(t);
              setRows((rs) => [row, ...rs]);
              setNovo("");
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Não foi possível salvar.");
            }
          }}
        >
          <Input value={novo} onChange={(e) => setNovo(e.target.value)} placeholder="Ex.: Só tenho interesse em editais acima de R$ 1 milhão" />
          <Button type="submit" disabled={!novo.trim()}>
            Adicionar
          </Button>
        </form>
        <div className="max-h-80 overflow-y-auto -mx-2">
          {loading ? (
            <div className="flex items-center gap-2 px-2 py-4 text-sm text-gray-500">
              <Loader2 className="w-4 h-4 animate-spin" /> Carregando…
            </div>
          ) : rows.length === 0 ? (
            <p className="px-2 py-4 text-sm text-gray-500">
              Nada ainda. Conforme você conversa, o assistente guarda aqui o que importa (área, orçamento, preferências).
            </p>
          ) : (
            <ul className="space-y-1">
              {rows.map((m) => (
                <li key={m.id} className="group flex items-start gap-2 rounded-md px-2 py-2 hover:bg-secondary/70">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-gray-900">{m.texto}</span>
                    <span className="block text-[11px] text-gray-400">
                      {ORIGEM_LABEL[m.origem]} · {new Date(m.criado_em).toLocaleDateString("pt-BR")}
                    </span>
                  </span>
                  <button
                    onClick={async () => {
                      try {
                        await deleteMemoria(m.id);
                        setRows((rs) => rs.filter((x) => x.id !== m.id));
                      } catch (err) {
                        toast.error(err instanceof Error ? err.message : "Não foi possível apagar.");
                      }
                    }}
                    className="p-1 rounded hover:bg-gray-200"
                    aria-label={`Apagar memória: ${m.texto}`}
                  >
                    <Trash2 className="w-3.5 h-3.5 text-gray-500" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
