/**
 * Perfil de elegibilidade: campos obrigatórios para casar o perfil com o público-alvo dos editais.
 * Espelho de origemlab-backend/src/lib/perfilElegibilidade.ts — mantenha os enums e a regra de
 * campos obrigatórios iguais nos dois lados.
 */
import type { UserProfile } from "./userProfile";

export const TIPOS_PROPONENTE = {
  ict_publica: "Universidade ou instituto de pesquisa público (ICT pública)",
  ict_privada: "Universidade ou ICT privada sem fins lucrativos",
  empresa: "Empresa",
  startup: "Startup",
  osc: "ONG, OSC, cooperativa ou associação",
  fundacao_apoio: "Fundação de apoio",
  sem_vinculo: "Pessoa física sem vínculo institucional",
} as const;
export type TipoProponente = keyof typeof TIPOS_PROPONENTE;

export const VINCULOS = {
  servidor_efetivo: "Servidor(a) efetivo(a) / docente do quadro",
  clt: "Empregado(a) CLT",
  temporario: "Contrato temporário / professor substituto / visitante",
  bolsista: "Bolsista (pós-doc, DTI, fixação etc.)",
  aposentado: "Aposentado(a) com vínculo (colaborador, emérito)",
  estudante: "Estudante de pós-graduação",
  socio: "Sócio(a) ou dirigente da empresa/entidade",
  sem_vinculo: "Sem vínculo",
} as const;
export type Vinculo = keyof typeof VINCULOS;

export type PerfilElegibilidadeCampos = {
  uf: string;
  tipoProponente: TipoProponente | "";
  vinculo: Vinculo | "";
  instituicao: string;
  palavrasChave: string[];
};

export function camposDoPerfil(p: UserProfile | null | undefined): PerfilElegibilidadeCampos {
  return {
    uf: p?.uf || "",
    tipoProponente: (p?.tipoProponente as TipoProponente) || "",
    vinculo: (p?.vinculo as Vinculo) || "",
    instituicao: p?.instituicao || "",
    palavrasChave: p?.palavrasChave || [],
  };
}

function temTitulacao(p: UserProfile): { titulacao: boolean; ano: boolean } {
  const concluidas = (p.curriculumData?.formacao || []).filter((f) => f?.nivel && !f.emAndamento);
  if (!concluidas.length) return { titulacao: false, ano: false };
  return { titulacao: true, ano: concluidas.some((f) => /\b(19|20)\d{2}\b/.test(String(f.anoConclusao || ""))) };
}

/** Campos obrigatórios que faltam (mesma regra do backend). Vazio = perfil completo para indicações. */
export function camposFaltando(p: UserProfile | null | undefined, override?: Partial<PerfilElegibilidadeCampos>): string[] {
  if (!p) return [];
  const c = { ...camposDoPerfil(p), ...override };
  const out: string[] = [];
  if (!c.uf) out.push("UF de atuação");
  if (!c.tipoProponente) out.push("Tipo de instituição/proponente");
  if (!c.vinculo) out.push("Tipo de vínculo");
  if (c.tipoProponente && c.tipoProponente !== "sem_vinculo" && !c.instituicao.trim()) out.push("Instituição");
  if (p.userType === "pesquisador") {
    const t = temTitulacao(p);
    if (!t.titulacao) out.push("Titulação (formação acadêmica)");
    else if (!t.ano) out.push("Ano de conclusão da titulação");
  }
  if (!(p.curriculumData?.areasAtuacaoCnpq || []).some((a) => a?.grandeArea?.codigo && a.grandeArea.codigo !== "custom")) {
    out.push("Áreas do conhecimento (CNPq)");
  }
  if (!c.palavrasChave.length) out.push("Palavras-chave de atuação");
  return out;
}

/** Só os campos que o formulário de elegibilidade cobre (titulação/áreas têm formulários próprios). */
export function camposFormularioFaltando(c: PerfilElegibilidadeCampos): string[] {
  const out: string[] = [];
  if (!c.uf) out.push("UF de atuação");
  if (!c.tipoProponente) out.push("Tipo de instituição/proponente");
  if (!c.vinculo) out.push("Tipo de vínculo");
  if (c.tipoProponente && c.tipoProponente !== "sem_vinculo" && !c.instituicao.trim()) out.push("Instituição");
  if (!c.palavrasChave.length) out.push("Palavras-chave de atuação");
  return out;
}

export function perfilElegibilidadePatch(c: PerfilElegibilidadeCampos): Record<string, unknown> {
  return {
    uf: c.uf || null,
    tipo_proponente: c.tipoProponente || null,
    vinculo: c.vinculo || null,
    instituicao: c.tipoProponente === "sem_vinculo" ? null : c.instituicao.trim() || null,
    palavras_chave: c.palavrasChave.map((p) => p.trim()).filter(Boolean).slice(0, 20),
  };
}
