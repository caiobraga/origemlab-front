import { useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { UF_LABELS } from "@/lib/projetoFormFields";
import {
  camposDoPerfil,
  camposFormularioFaltando,
  perfilElegibilidadePatch,
  TIPOS_PROPONENTE,
  VINCULOS,
  type PerfilElegibilidadeCampos,
  type TipoProponente,
  type Vinculo,
} from "@/lib/perfilElegibilidade";
import { savePerfilElegibilidade, type UserProfile } from "@/lib/userProfile";
import { notifyProfileUpdated } from "@/hooks/useUserProfile";
import { toast } from "sonner";

const selectClass =
  "w-full px-3 py-2 border border-gray-300 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-ring hover:border-gray-400";

type Props = {
  profile: UserProfile | null | undefined;
  submitLabel?: string;
  onSaved?: () => void;
};

/**
 * Campos obrigatórios do perfil para casar com o público-alvo dos editais:
 * UF, tipo de instituição/proponente, vínculo, instituição e palavras-chave.
 * (Titulação e áreas CNPq ficam nos formulários de formação e áreas.)
 */
export default function PerfilElegibilidadeForm({ profile, submitLabel = "Salvar", onSaved }: Props) {
  const [c, setC] = useState<PerfilElegibilidadeCampos>(() => camposDoPerfil(profile));
  const [novaPalavra, setNovaPalavra] = useState("");
  const [saving, setSaving] = useState(false);
  const [tentouSalvar, setTentouSalvar] = useState(false);

  const set = <K extends keyof PerfilElegibilidadeCampos>(k: K, v: PerfilElegibilidadeCampos[K]) => setC((prev) => ({ ...prev, [k]: v }));

  const addPalavras = (raw: string) => {
    const novas = raw
      .split(/[,;\n]/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (!novas.length) return;
    setC((prev) => ({
      ...prev,
      palavrasChave: [...new Set([...prev.palavrasChave, ...novas])].slice(0, 20),
    }));
    setNovaPalavra("");
  };

  const faltando = camposFormularioFaltando({
    ...c,
    palavrasChave: novaPalavra.trim() ? [...c.palavrasChave, novaPalavra.trim()] : c.palavrasChave,
  });
  const erro = (campo: string) => tentouSalvar && faltando.includes(campo);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setTentouSalvar(true);
    const final = novaPalavra.trim() ? { ...c, palavrasChave: [...new Set([...c.palavrasChave, novaPalavra.trim()])] } : c;
    if (camposFormularioFaltando(final).length) {
      toast.error("Preencha os campos obrigatórios destacados.");
      return;
    }
    setSaving(true);
    try {
      await savePerfilElegibilidade(perfilElegibilidadePatch(final));
      setC(final);
      setNovaPalavra("");
      notifyProfileUpdated();
      toast.success("Perfil para editais salvo");
      onSaved?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  };

  const precisaInstituicao = c.tipoProponente && c.tipoProponente !== "sem_vinculo";

  return (
    <form onSubmit={salvar} className="space-y-5" noValidate>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="pe-uf">UF onde você atua *</Label>
          <select
            id="pe-uf"
            className={`${selectClass} ${erro("UF de atuação") ? "border-red-500" : ""}`}
            value={c.uf}
            onChange={(e) => set("uf", e.target.value)}
            aria-invalid={erro("UF de atuação")}
          >
            <option value="">Selecione…</option>
            {Object.entries(UF_LABELS).map(([uf, nome]) => (
              <option key={uf} value={uf}>
                {nome} ({uf})
              </option>
            ))}
          </select>
          <p className="text-xs text-gray-500">Editais de fundações estaduais (FAPs) só aceitam proponentes do estado.</p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="pe-tipo">Você submete projetos por *</Label>
          <select
            id="pe-tipo"
            className={`${selectClass} ${erro("Tipo de instituição/proponente") ? "border-red-500" : ""}`}
            value={c.tipoProponente}
            onChange={(e) => set("tipoProponente", e.target.value as TipoProponente | "")}
            aria-invalid={erro("Tipo de instituição/proponente")}
          >
            <option value="">Selecione…</option>
            {Object.entries(TIPOS_PROPONENTE).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>

        {precisaInstituicao && (
          <div className="space-y-1.5">
            <Label htmlFor="pe-inst">Instituição *</Label>
            <Input
              id="pe-inst"
              value={c.instituicao}
              onChange={(e) => set("instituicao", e.target.value)}
              placeholder="Ex.: UFES, Embrapa, nome da empresa"
              className={erro("Instituição") ? "border-red-500" : ""}
              aria-invalid={erro("Instituição")}
            />
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="pe-vinculo">Seu vínculo com essa instituição *</Label>
          <select
            id="pe-vinculo"
            className={`${selectClass} ${erro("Tipo de vínculo") ? "border-red-500" : ""}`}
            value={c.vinculo}
            onChange={(e) => set("vinculo", e.target.value as Vinculo | "")}
            aria-invalid={erro("Tipo de vínculo")}
          >
            <option value="">Selecione…</option>
            {Object.entries(VINCULOS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <p className="text-xs text-gray-500">Muitos editais exigem vínculo formal do coordenador com a instituição.</p>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="pe-palavras">Palavras-chave da sua atuação *</Label>
        <div
          className={`flex flex-wrap gap-1.5 rounded-md border px-2 py-1.5 bg-white ${
            erro("Palavras-chave de atuação") ? "border-red-500" : "border-gray-300"
          }`}
        >
          {c.palavrasChave.map((p) => (
            <span key={p} className="inline-flex items-center gap-1 rounded bg-secondary px-2 py-0.5 text-sm text-primary">
              {p}
              <button
                type="button"
                onClick={() => set("palavrasChave", c.palavrasChave.filter((x) => x !== p))}
                aria-label={`Remover ${p}`}
                className="hover:text-red-600"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
          <input
            id="pe-palavras"
            value={novaPalavra}
            onChange={(e) => setNovaPalavra(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                addPalavras(novaPalavra);
              } else if (e.key === "Backspace" && !novaPalavra && c.palavrasChave.length) {
                set("palavrasChave", c.palavrasChave.slice(0, -1));
              }
            }}
            onBlur={() => addPalavras(novaPalavra)}
            placeholder={c.palavrasChave.length ? "Adicionar…" : "Ex.: bioinsumos, inteligência artificial, recursos hídricos"}
            className="flex-1 min-w-[160px] text-sm outline-none py-1"
          />
        </div>
        <p className="text-xs text-gray-500">Use Enter ou vírgula para separar. Elas definem os temas das suas indicações.</p>
      </div>

      <Button type="submit" disabled={saving} className="bg-primary hover:bg-primary/90 text-white">
        {saving ? (
          <>
            <Spinner className="mr-2" /> Salvando…
          </>
        ) : (
          submitLabel
        )}
      </Button>
    </form>
  );
}
