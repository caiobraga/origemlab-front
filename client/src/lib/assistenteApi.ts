import { apiFetch, apiUploadFile, ensureApiAuth } from "./backendApi";
import { USER_MESSAGES } from "./userMessages";

export type AssistenteConversa = {
  id: string;
  titulo: string;
  pesquisa_web: boolean;
  criado_em: string;
  atualizado_em: string;
};

export type FonteTipo = "upload" | "edital" | "nota";

export type AssistenteFonte = {
  id: string;
  conversa_id: string;
  tipo: FonteTipo;
  titulo: string;
  arquivo_nome: string | null;
  mime: string | null;
  edital_id: string | null;
  caracteres: number;
  ativa: boolean;
  criado_em: string;
};

export type EditalSugerido = {
  id: string;
  titulo: string;
  numero: string | null;
  orgao: string | null;
  prazo: string | null;
  valor: string | null;
  abrangencia: string;
  publico: string;
  link_oficial: string | null;
  pagina: string;
  relevancia?: number;
  perfil?: string;
  motivos?: string[];
};

export type WebHit = { title: string; url: string; snippet: string };

export type AssistenteMensagem = {
  id: string;
  conversa_id: string;
  role: "user" | "assistant";
  content: string;
  metadata: {
    editais?: EditalSugerido[];
    web?: WebHit[];
    fontes?: Array<{ id: number; nome: string; paginas: number | null }>;
    passos?: Array<{ ferramenta: string; resumo: string }>;
  };
  criado_em: string;
  /** Só no cliente: mensagem ainda não confirmada / com erro. */
  pendente?: boolean;
  erro?: boolean;
};

const BASE = "/api/assistente";
/** O agente pode pesquisar, ler editais inteiros e escrever: dá tempo de sobra. */
const MENSAGEM_TIMEOUT_MS = 240_000;

export async function listConversas(): Promise<AssistenteConversa[]> {
  const out = await apiFetch<{ rows: AssistenteConversa[] }>(`${BASE}/conversas`, { method: "GET" });
  return out.rows || [];
}

export async function createConversa(input?: { pesquisa_web?: boolean }): Promise<AssistenteConversa> {
  const out = await apiFetch<{ row: AssistenteConversa }>(`${BASE}/conversas`, {
    method: "POST",
    body: JSON.stringify(input || {}),
  });
  return out.row;
}

export async function getConversa(id: string): Promise<{
  conversa: AssistenteConversa;
  mensagens: AssistenteMensagem[];
  fontes: AssistenteFonte[];
}> {
  return apiFetch(`${BASE}/conversas/${encodeURIComponent(id)}`, { method: "GET" });
}

export async function patchConversa(
  id: string,
  patch: { titulo?: string; pesquisa_web?: boolean },
): Promise<AssistenteConversa> {
  const out = await apiFetch<{ row: AssistenteConversa }>(`${BASE}/conversas/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
  return out.row;
}

export async function deleteConversa(id: string): Promise<void> {
  await apiFetch(`${BASE}/conversas/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function enviarMensagem(
  conversaId: string,
  message: string,
): Promise<{
  mensagem_usuario: AssistenteMensagem;
  mensagem: AssistenteMensagem;
  fontes: AssistenteFonte[];
  conversa: AssistenteConversa;
}> {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), MENSAGEM_TIMEOUT_MS);
  try {
    return await apiFetch(`${BASE}/conversas/${encodeURIComponent(conversaId)}/mensagens`, {
      method: "POST",
      signal: controller.signal,
      body: JSON.stringify({ message }),
    });
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") throw new Error(USER_MESSAGES.slowResponse);
    throw e;
  } finally {
    clearTimeout(t);
  }
}

export async function uploadFonte(
  conversaId: string,
  file: File,
): Promise<{ fonte: AssistenteFonte; aviso?: string }> {
  await ensureApiAuth();
  return apiUploadFile(`${BASE}/conversas/${encodeURIComponent(conversaId)}/fontes`, file);
}

export async function addEditalFonte(conversaId: string, editalId: string): Promise<AssistenteFonte> {
  const out = await apiFetch<{ fonte: AssistenteFonte }>(
    `${BASE}/conversas/${encodeURIComponent(conversaId)}/fontes/edital`,
    { method: "POST", body: JSON.stringify({ edital_id: editalId }) },
  );
  return out.fonte;
}

export async function addNota(conversaId: string, conteudo: string, titulo?: string): Promise<AssistenteFonte> {
  const out = await apiFetch<{ fonte: AssistenteFonte }>(`${BASE}/conversas/${encodeURIComponent(conversaId)}/notas`, {
    method: "POST",
    body: JSON.stringify({ conteudo, titulo }),
  });
  return out.fonte;
}

export async function patchFonte(id: string, patch: { ativa?: boolean; titulo?: string }): Promise<AssistenteFonte> {
  const out = await apiFetch<{ fonte: AssistenteFonte }>(`${BASE}/fontes/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
  return out.fonte;
}

export async function deleteFonte(id: string): Promise<void> {
  await apiFetch(`${BASE}/fontes/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export const ACCEPT_DOCUMENTOS = ".pdf,.docx,.txt,.md,.csv";
