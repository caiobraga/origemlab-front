import { useQuery } from "@tanstack/react-query";
import { syncBackendSessionFromSupabase } from "@/lib/backendApi";
import {
  fetchEditaisFromSupabase,
  type EditaisListResponse,
} from "@/lib/editaisApi";

/** Tamanho da página: o backend limita `limit` a 200 por requisição. */
const PAGE_SIZE = 200;
/** Teto de segurança para não carregar sem fim se a API ignorar o offset. */
const MAX_PAGES = 10;

/**
 * Lista de editais em cache (sem scores) - carregamento rápido
 * Limita a LIST_LIMIT para não travar em bases grandes
 */
export function useEditaisList(userId: string | undefined, authReady = true) {
  return useQuery({
    queryKey: ["editais-list", userId],
    queryFn: async (): Promise<EditaisListResponse> => {
      await syncBackendSessionFromSupabase();
      // Pagina até trazer o catálogo inteiro: antes pedia 250 numa chamada, a API cortava
      // em 200 e o resto dos editais nunca aparecia (nem na busca, que é feita no cliente).
      const first = await fetchEditaisFromSupabase({ limit: PAGE_SIZE, offset: 0 });
      const rows = [...first.rows];
      const total = typeof first.count === "number" ? first.count : rows.length;
      let last = first.rows.length;
      for (let page = 1; page < MAX_PAGES && last >= PAGE_SIZE && rows.length < total; page++) {
        const next = await fetchEditaisFromSupabase({ limit: PAGE_SIZE, offset: rows.length });
        rows.push(...next.rows);
        last = next.rows.length;
      }
      return { ...first, rows };
    },
    enabled: !!userId && authReady,
    staleTime: 5 * 60 * 1000,  // 5 min
    cacheTime: 10 * 60 * 1000, // 10 min
    retry: 1,
  });
}
