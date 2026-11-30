import { useState, useEffect } from "react";
import { Link, useParams, useSearch } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { 
  ArrowLeft, AlertCircle, Loader2,
  Calendar, DollarSign, MapPin, Users, FileText, Sparkles,
  Shield, Clock, Download, Send, Info, ChevronDown, Target,
  TrendingUp, AlertTriangle, XCircle, CheckCircle, Building2,
  GraduationCap
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import ReactMarkdown from "react-markdown";
import EditalChat from "@/components/EditalChat";
import LeituraDinamica from "@/components/LeituraDinamica";
import { supabase } from "@/lib/supabase";
import { DatabaseEdital, fetchEditalById } from "@/lib/editaisApi";
import UpgradePlanBanner from "@/components/UpgradePlanBanner";
import { subscriptionUpgradeMessage, type EntitlementsPayload } from "@/lib/subscriptionEntitlements";
import { formatValorProjeto, formatPrazoInscricao } from "@/lib/editalFormatters";
import { getPrazoInscricaoDisplayPreferindoTimeline, shouldShowPrazoInscricaoReferencia } from "@/lib/editalSubmissionDeadline";
import { normalizeJsonLikeToMarkdown } from "@/lib/editalRichText";
import { useAuth } from "@/contexts/AuthContext";
import { useUserProfile } from "@/hooks/useUserProfile";
import { useActiveEmpresa } from "@/contexts/ActiveEmpresaProvider";
import { useSubscriptionEntitlements } from "@/hooks/useSubscriptionEntitlements";
import { fetchPropostaByEdital, updateProposta } from "@/lib/propostasApi";
import {
  fetchProjeto,
  fetchProjetos,
  gerarPropostaAdaptadaFromProjeto,
  gerarPropostaDoPerfil,
  type Projeto,
} from "@/lib/projetosApi";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLocation } from "wouter";
import { usePageScrollRestoration } from "@/hooks/usePageScrollRestoration";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

/**
 * QA manual (Detalhes do Edital) — evidências capturadas em `localhost:3000` (prints full-page):
 * - `qa-edital-5ced408a-full.png`
 * - `qa-edital-6ed92cfb-full.png`
 * - `qa-edital-a272c4d4-full.png`
 * - `qa-edital-63cd2f69-full.png`
 * - `qa-edital-3629573c-full.png`
 *
 * Checklist:
 * - [x] `5ced408a-a578-4107-91be-60aab080bf3f` — “Prazo de Inscrição” alinha com a fase **Inscrição** da timeline (fallback quando não há fase “submissão”), mantendo `prazo_inscricao` como referência quando diverge
 * - [x] `6ed92cfb-e2ad-47e9-acbf-fb4b5e5002a5` — “Prazo de Inscrição” alinha com **Data limite para submissão das propostas**; `prazo_inscricao` mostra outro recorte (“Outubro 2026”) como referência
 * - [x] `a272c4d4-054c-433d-a0c2-53d7c6d3f920` — timeline com **Invalid Date** não “prende” o prazo; volta para `formatPrazoInscricao` (texto ainda pode ser ruim — dado bruto)
 * - [x] `63cd2f69-f445-44bc-a841-930f515e3026` — múltiplos prazos embutidos no `prazo_inscricao` continuam listáveis; timeline inválida não sobrescreve
 * - [x] `3629573c-6aa4-4ffa-957b-c256b0bb77e4` — idem (múltiplos prazos + timeline inválida); critérios longos renderizam sem JSON cru
 */

interface EditalPdf {
  id: string;
  nome_arquivo: string;
  caminho_storage: string;
  url_original: string | null;
  tamanho_bytes: number | null;
  tipo_mime: string | null;
  criado_em: string;
}

export default function EditalDetails() {
  const params = useParams();
  const editalId = params.id || "";
  const [edital, setEdital] = useState<DatabaseEdital | null>(null);
  const [subscriptionBlocked, setSubscriptionBlocked] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [pdfs, setPdfs] = useState<EditalPdf[]>([]);
  const [loadingPdfs, setLoadingPdfs] = useState(true);
  const [linkCopiado, setLinkCopiado] = useState(false);
  const [gerandoProposta, setGerandoProposta] = useState(false);
  // Seletor de projeto: sem projeto de origem, a proposta é escrita a partir de um projeto escolhido.
  const [seletorProjetoAberto, setSeletorProjetoAberto] = useState(false);
  const [projetosUsuario, setProjetosUsuario] = useState<Projeto[] | null>(null);
  const [projetosErro, setProjetosErro] = useState(false);
  // Projeto de onde o usuário veio (/edital/:id?projeto=<id>): a proposta é escrita a partir dele.
  const searchString = useSearch();
  const projetoOrigemId = new URLSearchParams(searchString).get("projeto")?.trim() || "";
  const [projetoOrigem, setProjetoOrigem] = useState<Projeto | null>(null);
  const [pageEntitlements, setPageEntitlements] = useState<EntitlementsPayload | null>(null);
  const { user, loading: authLoading } = useAuth();
  const { profile, refetch: refetchProfile } = useUserProfile();
  const { activeEmpresaId, isConsultor } = useActiveEmpresa();
  const { entitlements: profileEntitlements, loading: entitlementsLoading } =
    useSubscriptionEntitlements();
  const entitlements = pageEntitlements ?? profileEntitlements;
  const canGenerateProposta = entitlements.features.propostas;
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  usePageScrollRestoration(`scroll_edital_${editalId}`, {
    enabled: Boolean(editalId),
    ready: !loading && Boolean(edital),
  });

  useEffect(() => {
    if (!projetoOrigemId || !user) {
      setProjetoOrigem(null);
      return;
    }
    let cancelled = false;
    fetchProjeto(projetoOrigemId)
      .then((p) => {
        if (!cancelled) setProjetoOrigem(p);
      })
      .catch(() => {
        if (!cancelled) setProjetoOrigem(null);
      });
    return () => {
      cancelled = true;
    };
  }, [projetoOrigemId, user]);

  // Redirecionar para login se não estiver autenticado
  useEffect(() => {
    if (!authLoading && !user) {
      toast.info("Faça login para ver os detalhes completos do edital");
      setLocation(`/login?redirect=/edital/${editalId}`);
    }
  }, [user, authLoading, editalId, setLocation]);

  // Buscar dados do edital (apenas se estiver autenticado)
  useEffect(() => {
    async function fetchEdital() {
      // Não buscar se não estiver autenticado
      if (!user || authLoading) {
        return;
      }

      try {
        setLoading(true);
        setSubscriptionBlocked(null);
        const out = await fetchEditalById(editalId);
        setEdital(out.row as any);
        if (out.entitlements) {
          setPageEntitlements(out.entitlements);
          void refetchProfile();
          void queryClient.invalidateQueries({ queryKey: ["editais-list"] });
        }
      } catch (error) {
        const msg = error instanceof Error ? error.message : "Erro ao carregar dados do edital";
        if (msg.includes("Plano gratuito") || msg.includes("subscription_limit") || msg.includes("Assine")) {
          setSubscriptionBlocked(msg);
          setEdital(null);
        } else {
          console.error("Erro ao buscar edital:", error);
          toast.error(msg);
        }
      } finally {
        setLoading(false);
      }
    }

    if (editalId && user) {
      fetchEdital();
    }
  }, [editalId, user, authLoading]);

  // Buscar PDFs do edital (apenas se estiver autenticado)
  useEffect(() => {
    async function fetchPdfs() {
      if (!editalId || !user || authLoading) return;
      
      try {
        setLoadingPdfs(true);
        const { data, error } = await supabase
          .from("edital_pdfs")
          .select("id, nome_arquivo, caminho_storage, url_original, tamanho_bytes, tipo_mime, criado_em")
          .eq("edital_id", editalId)
          .order("criado_em", { ascending: true });

        if (error) {
          console.error("Erro ao buscar PDFs:", error);
          toast.error("Erro ao carregar arquivos do edital");
        } else {
          // IMPORTANTE: Remover duplicatas baseado em caminho_storage (chave única)
          // Isso evita mostrar o mesmo PDF múltiplas vezes
          // Usar Map com chave composta: caminho_storage + nome_arquivo (para garantir unicidade)
          const uniquePdfs = new Map<string, EditalPdf>();
          
          (data || []).forEach((pdf: EditalPdf) => {
            // Criar chave única baseada em caminho_storage (já inclui fonte/numero/nome)
            // Normalizar para comparação (lowercase, trim)
            const key = pdf.caminho_storage.toLowerCase().trim();
            
            // Se já existe, manter o mais completo (com mais informações)
            if (!uniquePdfs.has(key)) {
              uniquePdfs.set(key, pdf);
            } else {
              const existing = uniquePdfs.get(key)!;
              // Preferir o que tem mais informações:
              // 1. Tem tamanho_bytes
              // 2. Tem tipo_mime
              // 3. Mais recente (criado_em mais recente)
              const existingScore = (existing.tamanho_bytes ? 1 : 0) + (existing.tipo_mime ? 1 : 0);
              const newScore = (pdf.tamanho_bytes ? 1 : 0) + (pdf.tipo_mime ? 1 : 0);
              
              if (newScore > existingScore) {
                uniquePdfs.set(key, pdf);
              } else if (newScore === existingScore) {
                // Se empate, manter o mais recente
                const existingDate = new Date(existing.criado_em || 0).getTime();
                const newDate = new Date(pdf.criado_em || 0).getTime();
                if (newDate > existingDate) {
                  uniquePdfs.set(key, pdf);
                }
              }
            }
          });
          
          const pdfsArray = Array.from(uniquePdfs.values());
          
          // Log para debug
          if (data && data.length > pdfsArray.length) {
            console.log(`⚠️ Removidas ${data.length - pdfsArray.length} duplicata(s) de PDFs`);
            console.log(`   Total recebido: ${data.length}`);
            console.log(`   Total único: ${pdfsArray.length}`);
          }
          
          setPdfs(pdfsArray);
          
          // Se não encontrou PDFs mas o edital tem url_original, tentar usar ela
          if (pdfsArray.length === 0 && edital?.link) {
            console.log("Nenhum PDF encontrado no banco, usando link do edital:", edital.link);
          }
        }
      } catch (error) {
        console.error("Erro ao buscar PDFs:", error);
        toast.error("Erro ao carregar arquivos do edital");
      } finally {
        setLoadingPdfs(false);
      }
    }

    if (editalId && user) {
      fetchPdfs();
    }
  }, [editalId, edital, user, authLoading]);

  const prazoInscricaoResumo = edital
    ? getPrazoInscricaoDisplayPreferindoTimeline(edital.prazo_inscricao, edital.timeline_estimada, {
        data_encerramento: edital.data_encerramento,
        criado_em: edital.criado_em,
      })
    : null;

  // Função para fazer download do arquivo
  const handleDownloadPdf = async (pdf: EditalPdf) => {
    try {
      // Tentar baixar do nosso storage primeiro para manter o usuário no site.
      // url_original (FAPES, etc.) só é usado como fallback se o storage falhar.
      // IMPORTANTE: Tentar múltiplas estratégias para baixar o PDF
      console.log("Tentando baixar PDF do storage:", pdf);
      console.log("Caminho storage:", pdf.caminho_storage);
      
      let downloadData: Blob | null = null;
      let downloadError: any = null;
      
      // Estratégia 1: Tentar obter URL pública do Supabase Storage
      // Isso é mais confiável que download direto
      try {
        const pathParts = pdf.caminho_storage.split('/');
        if (pathParts.length >= 3) {
          const { data: publicUrl } = supabase.storage
            .from('edital-pdfs')
            .getPublicUrl(pdf.caminho_storage);
          
          if (publicUrl?.publicUrl) {
            console.log("Tentativa 1 - URL pública:", publicUrl.publicUrl);
            // Tentar baixar via fetch usando a URL pública
            const response = await fetch(publicUrl.publicUrl);
            if (response.ok) {
              downloadData = await response.blob();
              console.log("✅ Download via URL pública bem-sucedido");
            } else {
              console.log("Erro ao baixar via URL pública:", response.status);
            }
          }
        }
      } catch (e) {
        console.log("Erro na tentativa de URL pública:", e);
      }
      
      // Estratégia 2: Tentar com caminho codificado
      if (!downloadData) {
        const encodedPath = pdf.caminho_storage.split('/').map(segment => encodeURIComponent(segment)).join('/');
        console.log("Tentativa 2 - Caminho codificado:", encodedPath);
        
        const { data: data2, error: error2 } = await supabase.storage
          .from('edital-pdfs')
          .download(encodedPath);
        
        if (!error2 && data2) {
          downloadData = data2;
          console.log("✅ Download via caminho codificado bem-sucedido");
        } else {
          downloadError = error2;
          console.log("Erro na tentativa 2:", error2);
        }
      }
      
      // Estratégia 3: Tentar com caminho original
      if (!downloadData) {
        console.log("Tentativa 3 - Caminho original:", pdf.caminho_storage);
        const { data: data3, error: error3 } = await supabase.storage
          .from('edital-pdfs')
          .download(pdf.caminho_storage);
        
        if (!error3 && data3) {
          downloadData = data3;
          console.log("✅ Download via caminho original bem-sucedido");
        } else {
          downloadError = error3;
          console.log("Erro na tentativa 3:", error3);
        }
      }
      
      // Estratégia 4: Tentar buscar pelo nome do arquivo na pasta do edital
      if (!downloadData) {
        const pathParts = pdf.caminho_storage.split('/');
        if (pathParts.length >= 2) {
          const fonte = pathParts[0];
          const numero = pathParts[1];
          const fileName = pathParts[2] || pdf.nome_arquivo;
          
          console.log("Tentativa 4 - Buscar por pasta:", `${fonte}/${numero}`);
          
          // Listar arquivos na pasta e encontrar o correto
          const { data: files, error: listError } = await supabase.storage
            .from('edital-pdfs')
            .list(`${fonte}/${numero}`);
          
          if (!listError && files && files.length > 0) {
            console.log("Arquivos encontrados na pasta:", files.map(f => f.name));
            
            // Procurar arquivo que corresponda ao nome (pode ter sido sanitizado)
            const matchingFile = files.find(f => {
              const fName = f.name.toLowerCase();
              const pdfName = pdf.nome_arquivo.toLowerCase();
              const fileNameLower = fileName.toLowerCase();
              
              return fName === fileNameLower || 
                     fName === pdfName ||
                     decodeURIComponent(fName) === pdfName ||
                     fName.replace(/_/g, ' ') === pdfName.replace(/_/g, ' ') ||
                     fName.replace(/_/g, '-') === pdfName.replace(/_/g, '-');
            });
            
            if (matchingFile) {
              const finalPath = `${fonte}/${numero}/${matchingFile.name}`;
              console.log("Tentativa 4 - Arquivo encontrado:", finalPath);
              
              const { data: data4, error: error4 } = await supabase.storage
                .from('edital-pdfs')
                .download(finalPath);
              
              if (!error4 && data4) {
                downloadData = data4;
                console.log("✅ Download via busca na pasta bem-sucedido");
              } else {
                downloadError = error4;
                console.log("Erro na tentativa 4:", error4);
              }
            } else {
              console.log("Nenhum arquivo correspondente encontrado na pasta");
            }
          } else {
            console.log("Erro ao listar arquivos ou pasta vazia:", listError);
          }
        }
      }

      if (!downloadData) {
        console.error("Erro ao baixar PDF após todas as tentativas:", downloadError);
        const errorMsg = downloadError?.message || 'Arquivo não encontrado no storage';
        toast.error(`Erro ao baixar arquivo: ${errorMsg}`);
        
        // Se tiver URL original como fallback, tentar usar ela
        if (pdf.url_original) {
          console.log("Tentando usar URL original como fallback");
          window.open(pdf.url_original, '_blank');
          toast.info("Abrindo link original do arquivo");
        }
        return;
      }

      // Criar link de download
      const url = URL.createObjectURL(downloadData);
      const link = document.createElement('a');
      link.href = url;
      // Sanitizar nome do arquivo para download (remover caracteres problemáticos)
      const safeFileName = pdf.nome_arquivo.replace(/[^a-zA-Z0-9._-]/g, '_');
      link.download = safeFileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      
      toast.success("Download iniciado");
    } catch (error) {
      console.error("Erro ao fazer download:", error);
      toast.error(`Erro ao baixar arquivo: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
    }
  };

  // Função para formatar tamanho do arquivo
  const formatFileSize = (bytes: number | null): string => {
    if (!bytes) return "Tamanho desconhecido";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };



  // Função para compartilhar edital
  const handleCompartilhar = async () => {
    const urlCompleta = window.location.href;
    const tituloEdital = edital?.titulo || "Edital";
    const textoCompartilhamento = `Confira este edital: ${tituloEdital}`;

    // Tentar usar Web Share API (mobile)
    if (navigator.share) {
      try {
        await navigator.share({
          title: tituloEdital,
          text: textoCompartilhamento,
          url: urlCompleta,
        });
        toast.success("Compartilhado com sucesso!");
        return;
      } catch (error: any) {
        // Se o usuário cancelar, não fazer nada
        if (error.name === "AbortError") {
          return;
        }
        // Se der erro, continuar com fallback
      }
    }

    // Fallback: copiar link para área de transferência
    try {
      await navigator.clipboard.writeText(urlCompleta);
      setLinkCopiado(true);
      toast.success("Link copiado para a área de transferência!");
      setTimeout(() => setLinkCopiado(false), 2000);
    } catch (error) {
      console.error("Erro ao copiar link:", error);
      toast.error("Erro ao copiar link. Tente novamente.");
    }
  };

  // Função para compartilhar no WhatsApp
  const handleCompartilharWhatsApp = () => {
    const urlCompleta = window.location.href;
    const tituloEdital = edital?.titulo || "Edital";
    const texto = `Confira este edital: ${tituloEdital}\n\n${urlCompleta}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, "_blank");
  };

  // Função para compartilhar por Email
  const handleCompartilharEmail = () => {
    const urlCompleta = window.location.href;
    const tituloEdital = edital?.titulo || "Edital";
    const assunto = `Edital: ${tituloEdital}`;
    const corpo = `Olá!\n\nEncontrei este edital que pode ser do seu interesse:\n\n${tituloEdital}\n\n${urlCompleta}`;
    window.open(`mailto:?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`, "_blank");
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "aprovado":
        return <Badge className="bg-green-100 text-green-700 border-green-200">✓ Aprovado</Badge>;
      case "atencao":
        return <Badge className="bg-yellow-100 text-yellow-700 border-yellow-200">⚠ Atenção</Badge>;
      case "reprovado":
        return <Badge className="bg-red-100 text-red-700 border-red-200">✗ Reprovado</Badge>;
      default:
        return <Badge variant="outline">N/A</Badge>;
    }
  };

  const handleGerarPropostaClick = () => {
    if (!user) {
      toast.error("Faça login para gerar uma proposta");
      return;
    }
    if (entitlementsLoading) return;
    if (!canGenerateProposta) {
      toast.error(subscriptionUpgradeMessage("propostas"));
      setLocation("/planos");
      return;
    }
    void handleGerarProposta();
  };

  /** Veio de um projeto: escreve a proposta adaptando as seções do projeto ao edital. */
  const gerarPropostaDoProjeto = async (projeto: Projeto) => {
    if (!user) return;
    const toastId = "gerar-proposta";
    setGerandoProposta(true);
    try {
      // Proposta já escrita para este edital: não sobrescreve, só vincula ao projeto e abre.
      const existing = await fetchPropostaByEdital(user.id, editalId);
      const d = (existing?.campos_formulario as any)?.detalhamento_projeto || {};
      const preenchidos = [
        d.resumo_publicavel,
        d.caracterizacao_problema,
        d.objetivo_geral,
        d.detalhamento_projeto,
        d.beneficios_resultados_esperados,
      ].filter((t) => String(t || "").trim().length > 40).length;
      if (existing && preenchidos >= 2) {
        if (!existing.projeto_id) {
          await updateProposta(existing.id, user.id, { projeto_id: projeto.id });
        }
        toast.message("Você já tem uma proposta para este edital — abrindo para revisar.", { id: toastId });
        setLocation(`/propostas/${existing.id}`);
        return;
      }

      toast.loading(`Escrevendo a proposta com base no projeto “${projeto.titulo}”…`, { id: toastId });
      const { proposta, fieldsAdapted, fieldsFailed } = await gerarPropostaAdaptadaFromProjeto({
        projetoId: projeto.id,
        editalId,
        force: true,
        onProgress: (p) => {
          if (p.total > 0 && p.current > 0) {
            toast.loading(`${p.current} de ${p.total}: ${p.field}`, { id: toastId });
          }
        },
      });
      const n = fieldsAdapted?.length ?? 0;
      const failed = fieldsFailed?.length ?? 0;
      if (n === 0 && failed > 0) {
        toast.error(
          "A IA não conseguiu adaptar o texto agora. A proposta foi aberta com o texto do projeto; tente gerar de novo mais tarde.",
          { id: toastId },
        );
        setLocation(`/propostas/${proposta.id}`);
        return;
      }
      toast.success(
        failed > 0
          ? `Proposta pronta: ${n} seções adaptadas do projeto (${failed} mantiveram rascunho). Revise no editor.`
          : `Proposta escrita a partir do projeto, com ${n} seções adaptadas ao edital.`,
        { id: toastId },
      );
      setLocation(`/propostas/${proposta.id}`);
    } catch (error) {
      console.error("Erro ao gerar proposta do projeto:", error);
      const msg = error instanceof Error ? error.message : "Erro ao criar proposta";
      if (msg.includes("plano Pro") || msg.includes("subscription_required") || msg.includes("Assine")) {
        setLocation("/planos");
      }
      toast.error(msg, { id: toastId });
    } finally {
      setGerandoProposta(false);
    }
  };

  // Função para gerar proposta com IA
  const handleGerarProposta = async () => {
    if (!user) {
      toast.error("Faça login para gerar uma proposta");
      return;
    }
    if (!canGenerateProposta) {
      toast.error(subscriptionUpgradeMessage("propostas"));
      setLocation("/planos");
      return;
    }

    if (!editalId) {
      toast.error("ID do edital não encontrado");
      return;
    }

    if (projetoOrigem) {
      await gerarPropostaDoProjeto(projetoOrigem);
      return;
    }

    await gerarPropostaDoZero();
  };

  /** Sem projeto: a IA concebe e escreve a proposta com o perfil, o edital e referências da internet. */
  const gerarPropostaDoZero = async () => {
    if (!user) return;
    const toastId = "gerar-proposta";
    setGerandoProposta(true);
    try {
      toast.loading("Lendo o edital e o seu perfil…", { id: toastId });
      const { proposta, created, adapted, fieldsAdapted, fieldsFailed, message } = await gerarPropostaDoPerfil({
        editalId,
        empresaId: isConsultor ? activeEmpresaId : null,
        onProgress: (p) => {
          if (p.total > 0) {
            toast.loading(
              p.current <= 1 ? `${p.field}…` : `Escrevendo a proposta: ${p.current} de ${p.total} (${p.field})`,
              { id: toastId },
            );
          }
        },
      });
      if (!created && !adapted) {
        toast.message(message || "Você já tem uma proposta para este edital — abrindo para revisar.", { id: toastId });
        setLocation(`/propostas/${proposta.id}`);
        return;
      }
      const n = fieldsAdapted?.length ?? 0;
      const failed = fieldsFailed?.length ?? 0;
      if (n === 0) {
        toast.error("A IA não conseguiu escrever as seções agora. Tente gerar de novo em alguns minutos.", { id: toastId });
        setLocation(`/propostas/${proposta.id}`);
        return;
      }
      toast.success(
        failed > 0
          ? `Proposta escrita: ${n} seções preenchidas (${failed} ficaram em branco). Revise no editor.`
          : `Proposta escrita com ${n} seções preenchidas. Revise e complete os marcadores [inserir …].`,
        { id: toastId },
      );
      setLocation(`/propostas/${proposta.id}`);
    } catch (error) {
      console.error("Erro ao gerar proposta do perfil:", error);
      const msg = error instanceof Error ? error.message : "Erro ao gerar proposta";
      if (msg.includes("plano Pro") || msg.includes("subscription_required") || msg.includes("Assine")) {
        setLocation("/planos");
      }
      toast.error(msg, { id: toastId });
    } finally {
      setGerandoProposta(false);
    }
  };

  const abrirSeletorProjeto = () => {
    setSeletorProjetoAberto(true);
    setProjetosUsuario(null);
    setProjetosErro(false);
    const empresaScope = isConsultor ? activeEmpresaId || undefined : undefined;
    fetchProjetos(empresaScope)
      .then((rows) => setProjetosUsuario(rows.filter((p) => p.status !== "arquivado")))
      .catch(() => {
        setProjetosErro(true);
        setProjetosUsuario([]);
      });
  };

  const escolherProjeto = (projeto: Projeto) => {
    setSeletorProjetoAberto(false);
    setProjetoOrigem(projeto);
    void gerarPropostaDoProjeto(projeto);
  };

  if (!authLoading && !user) {
    return (
      <div className="min-h-screen bg-[color:var(--background)] flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-8 h-8 animate-spin text-primary mx-auto mb-4" />
          <p className="text-gray-600">Redirecionando para login...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[color:var(--background)]">
      {/* Header */}
      <header className="bg-[color:var(--background)]/95 border-b border-[color:var(--institutional-line)] sticky top-0 z-10 backdrop-blur-sm">
        <div className="container py-3 md:py-4">
          <div className="flex items-start gap-2 md:gap-4">
            <Link href="/dashboard">
              <Button variant="ghost" size="sm" className="flex-shrink-0">
                <ArrowLeft className="w-4 h-4 md:mr-2" />
                <span className="hidden md:inline">Voltar</span>
              </Button>
            </Link>
            <div className="flex-1 min-w-0">
              <h1 className="text-lg md:text-2xl font-bold text-gray-900 break-words">
                {loading ? "Carregando..." : edital?.titulo || "Edital não encontrado"}
              </h1>
              <p className="text-xs md:text-sm text-gray-600 break-words">
                {edital?.orgao || ""} {edital?.numero ? `- Edital ${edital.numero}` : ""}
              </p>
            </div>
            {/* Ações no Header */}
            <div className="flex items-center gap-2 flex-shrink-0">
              <Button 
                className="bg-primary hover:bg-primary/90 hidden sm:flex"
                onClick={handleGerarPropostaClick}
                disabled={gerandoProposta || !user || entitlementsLoading}
                size="sm"
              >
                {gerandoProposta ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Gerando...
                  </>
                ) : canGenerateProposta ? (
                  <>
                    <Sparkles className="w-4 h-4 mr-2" />
                    Gerar proposta
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 mr-2" />
                    Assinar Pro
                  </>
                )}
              </Button>
              <Button 
                variant="outline" 
                size="sm"
                onClick={handleCompartilhar}
                className="hidden sm:flex"
              >
                <Send className={`w-4 h-4 ${linkCopiado ? "text-primary" : ""}`} />
              </Button>
              {/* Menu mobile - botões menores */}
              <div className="flex gap-1 sm:hidden">
                <Button 
                  className="bg-primary hover:bg-primary/90"
                  onClick={handleGerarPropostaClick}
                  disabled={gerandoProposta || !user || entitlementsLoading}
                  size="sm"
                >
                  {gerandoProposta ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                </Button>
                <Button 
                  variant="outline" 
                  size="sm"
                  onClick={handleCompartilhar}
                >
                  <Send className={`w-4 h-4 ${linkCopiado ? "text-primary" : ""}`} />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </header>

      <div className="container py-4 md:py-8">
        {!loading && subscriptionBlocked && (
          <UpgradePlanBanner message={subscriptionBlocked || subscriptionUpgradeMessage("editais_catalog")} />
        )}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-6">
          {/* Coluna Principal */}
          <div className="lg:col-span-2 space-y-4 md:space-y-6">
            {/* Resumo Executivo - Informações Críticas para Decisão */}
            {!loading && edital && (
              <div className="institutional-surface rounded-md p-6 md:p-8">
                <div className="flex items-start justify-between mb-6">
                  <div className="flex items-center gap-3">
                    <Target className="w-6 h-6 text-primary" />
                    <h2 className="text-xl md:text-2xl font-bold text-gray-900">Resumo Executivo</h2>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                  {/* Prazo - Mais Urgente */}
                  <div className="bg-white rounded-sm p-4 border-l-4 border-primary">
                    <div className="flex items-center gap-2 mb-2">
                      <Clock className="w-5 h-5 text-red-600" />
                      <span className="text-sm font-semibold text-gray-700">Prazo de Inscrição</span>
                    </div>
                    {(() => {
                      const prazoResumo = getPrazoInscricaoDisplayPreferindoTimeline(
                        edital?.prazo_inscricao,
                        edital?.timeline_estimada,
                        {
                          data_encerramento: edital?.data_encerramento,
                          criado_em: edital?.criado_em,
                        },
                      );
                      const prazoFormatado = formatPrazoInscricao(edital?.prazo_inscricao);
                      return (
                        <div className="space-y-1">
                          <div className="text-lg font-bold text-gray-900">{prazoResumo.display}</div>
                          {shouldShowPrazoInscricaoReferencia(edital?.prazo_inscricao, prazoResumo.display) && (
                            <div className="text-xs text-gray-600">
                              Campo `prazo_inscricao` (referência):{" "}
                              <span className="font-medium text-gray-800">{prazoFormatado.display}</span>
                            </div>
                          )}
                          {prazoResumo.deadlineSubmissao && prazoResumo.faseNome && (
                            <div className="text-xs text-gray-600">
                              Fonte: fase <span className="font-medium text-gray-800">{prazoResumo.faseNome}</span>
                              {prazoResumo.fasePrazoTexto ? (
                                <>
                                  {" "}
                                  — <span className="text-gray-700">{prazoResumo.fasePrazoTexto}</span>
                                </>
                              ) : null}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Valor */}
                  <div className="bg-white rounded-sm p-4 border-l-4 border-primary">
                    <div className="flex items-center gap-2 mb-2">
                      <DollarSign className="w-5 h-5 text-primary" />
                      <span className="text-sm font-semibold text-gray-700">
                        {formatValorProjeto(edital?.valor_projeto).escopo === 'total_chamada'
                          ? 'Orçamento total da chamada'
                          : 'Valor do Projeto'}
                      </span>
                    </div>
                    {(() => {
                      const valorFormatado = formatValorProjeto(edital?.valor_projeto);
                      return (
                        <div className="text-lg font-bold text-gray-900 min-w-0 max-w-full break-words">
                          {valorFormatado.display === 'Não informado' ? (
                            <span className="text-gray-500">Não informado</span>
                          ) : (
                            valorFormatado.display
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Valor por bolsa: só aparece quando a extração encontrou um valor */}
                  {edital?.valor_bolsa && (
                    <div className="bg-white rounded-sm p-4 border-l-4 border-primary">
                      <div className="flex items-center gap-2 mb-2">
                        <GraduationCap className="w-5 h-5 text-primary" />
                        <span className="text-sm font-semibold text-gray-700">Valor por bolsa</span>
                      </div>
                      <div className="text-lg font-bold text-gray-900 min-w-0 max-w-full break-words">
                        {edital.valor_bolsa}
                      </div>
                    </div>
                  )}

                  {/* Tipo de Edital */}
                  <div className="bg-white rounded-sm p-4 border-l-4 border-primary">
                    <div className="flex items-center gap-2 mb-2">
                      <Users className="w-5 h-5 text-primary" />
                      <span className="text-sm font-semibold text-gray-700">Tipo de Edital</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {edital.is_researcher && (
                        <Badge className="bg-secondary text-primary border-border">
                          <GraduationCap className="w-3 h-3 mr-1" />
                          Pesquisadores
                        </Badge>
                      )}
                      {edital.is_company && (
                        <Badge className="bg-green-100 text-green-700 border-green-200">
                          <Building2 className="w-3 h-3 mr-1" />
                          Empresas
                        </Badge>
                      )}
                      {!edital.is_researcher && !edital.is_company && (
                        <Badge variant="outline">Não especificado</Badge>
                      )}
                    </div>
                  </div>

                  {/* Localização */}
                  {edital.localizacao && edital.localizacao !== 'Não informado' && (
                    <div className="bg-white rounded-sm p-4 border-l-4 border-primary">
                      <div className="flex items-center gap-2 mb-2">
                        <MapPin className="w-5 h-5 text-primary" />
                        <span className="text-sm font-semibold text-gray-700">Localização</span>
                      </div>
                      <div className="text-lg font-bold text-gray-900">{edital.localizacao}</div>
                    </div>
                  )}
                </div>

              </div>
            )}

            {/* Informações Detalhadas - Organizadas em Accordion */}
            <Accordion type="multiple" defaultValue={["leitura", "essenciais"]} className="space-y-4">
              {/* Leitura dinâmica (IA sobre o texto integral) */}
              {editalId && (
                <AccordionItem value="leitura" className="bg-white rounded-md shadow-sm border border-border">
                  <AccordionTrigger className="px-4 md:px-6 py-4 hover:no-underline">
                    <div className="flex items-center gap-3 text-left">
                      <Sparkles className="w-5 h-5 text-primary shrink-0" />
                      <div>
                        <h2 className="text-lg md:text-xl font-bold text-gray-900">Principais pontos do edital</h2>
                        <p className="text-xs md:text-sm font-normal text-gray-600">
                          Cronograma, valores, público-alvo, uso dos recursos e pontuação, com fonte e página
                        </p>
                      </div>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="px-4 md:px-6 pb-6">
                    <LeituraDinamica editalId={editalId} titulo={edital?.titulo || "Edital"} />
                  </AccordionContent>
                </AccordionItem>
              )}

              {/* Informações Essenciais */}
              <AccordionItem value="essenciais" className="bg-white rounded-md shadow-sm border border-border">
                <AccordionTrigger className="px-4 md:px-6 py-4 hover:no-underline">
                  <div className="flex items-center gap-3">
                    <Info className="w-5 h-5 text-primary" />
                    <h2 className="text-lg md:text-xl font-bold text-gray-900">Informações Essenciais</h2>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="px-4 md:px-6 pb-6">
              
                  {loading ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="w-6 h-6 animate-spin text-primary" />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="flex items-start gap-3">
                        <DollarSign className="w-5 h-5 text-primary mt-1" />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm text-gray-600">
                            {formatValorProjeto(edital?.valor_projeto).escopo === 'total_chamada'
                              ? 'Orçamento total da chamada'
                              : 'Valor por Projeto'}
                          </div>
                          {(() => {
                            const valorFormatado = formatValorProjeto(edital?.valor_projeto);
                            if (valorFormatado.display === 'Não informado') {
                              return <div className="font-bold text-lg text-gray-500">Não informado</div>;
                            }
                            return (
                              <>
                                <div className="font-bold text-lg break-words max-w-full">{valorFormatado.display}</div>
                                {valorFormatado.details &&
                                  (valorFormatado.details.length > 1 || valorFormatado.escopo === 'total_chamada') && (
                                  <div className="space-y-1 mt-2 min-w-0">
                                    {valorFormatado.escopo !== 'total_chamada' && (
                                      <div className="text-xs text-gray-500 font-medium">
                                        {valorFormatado.details.length} valores disponíveis:
                                      </div>
                                    )}
                                    {valorFormatado.details.map((valor, idx) => (
                                      <div key={idx} className="text-sm text-gray-600 border-l-2 border-primary pl-2 break-words">
                                        {valor}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      </div>

                      <div className="flex items-start gap-3">
                        <Calendar className="w-5 h-5 text-primary mt-1" />
                        <div className="flex-1">
                          <div className="text-sm text-gray-600">Prazo de Inscrição</div>
                          {(() => {
                            const prazoResumo = prazoInscricaoResumo || {
                              display: formatPrazoInscricao(edital?.prazo_inscricao).display,
                              details: formatPrazoInscricao(edital?.prazo_inscricao).details,
                              deadlineSubmissao: null,
                            };
                            const prazoFormatado = formatPrazoInscricao(edital?.prazo_inscricao);
                            if (!prazoResumo.details || prazoResumo.details.length <= 1) {
                              return (
                                <div className="space-y-1">
                                  <div className="font-bold text-lg">{prazoResumo.display}</div>
                                  {shouldShowPrazoInscricaoReferencia(edital?.prazo_inscricao, prazoResumo.display) && (
                                    <div className="text-xs text-gray-600">
                                      Referência (`prazo_inscricao`):{" "}
                                      <span className="font-medium text-gray-800">{prazoFormatado.display}</span>
                                    </div>
                                  )}
                                </div>
                              );
                            }
                            return (
                              <div className="space-y-2">
                                <div className="font-bold text-lg">{prazoResumo.display}</div>
                                {shouldShowPrazoInscricaoReferencia(edital?.prazo_inscricao, prazoResumo.display) && (
                                  <div className="text-xs text-gray-600">
                                    Referência (`prazo_inscricao`):{" "}
                                    <span className="font-medium text-gray-800">{prazoFormatado.display}</span>
                                  </div>
                                )}
                                <div className="space-y-1 mt-2">
                                  {prazoResumo.details.map((prazo, idx) => {
                                    if (typeof prazo === "string") {
                                      return (
                                        <div key={idx} className="text-sm text-gray-600 border-l-2 border-primary pl-2">
                                          {prazo}
                                        </div>
                                      );
                                    }
                                    return (
                                      <div key={idx} className="text-sm text-gray-600 border-l-2 border-primary pl-2">
                                        {prazo.chamada && (
                                          <div className="font-semibold text-gray-900">{prazo.chamada}</div>
                                        )}
                                        {prazo.inicio && prazo.fim ? (
                                          <div>De {prazo.inicio} até {prazo.fim}{prazo.horario ? ` às ${prazo.horario}` : ""}</div>
                                        ) : prazo.fim ? (
                                          <div>Até {prazo.fim}{prazo.horario ? ` às ${prazo.horario}` : ""}</div>
                                        ) : prazo.prazo ? (
                                          <div>{prazo.prazo}</div>
                                        ) : null}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      </div>

                      {edital?.localizacao && edital.localizacao !== 'Não informado' && (
                        <div className="flex items-start gap-3">
                          <MapPin className="w-5 h-5 text-primary mt-1" />
                          <div className="flex-1">
                            <div className="text-sm text-gray-600">Localização</div>
                            <div className="font-bold text-lg">{edital.localizacao}</div>
                          </div>
                        </div>
                      )}

                      {edital?.vagas && edital.vagas !== 'Não informado' && (
                        <div className="flex items-start gap-3">
                          <Users className="w-5 h-5 text-primary mt-1" />
                          <div className="flex-1">
                            <div className="text-sm text-gray-600">Vagas</div>
                            <div className="font-bold text-lg">{edital.vagas}</div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </AccordionContent>
              </AccordionItem>

              {/* Descrição */}
              <AccordionItem value="descricao" className="bg-white rounded-md shadow-sm border border-border">
                <AccordionTrigger className="px-4 md:px-6 py-4 hover:no-underline">
                  <div className="flex items-center gap-3">
                    <FileText className="w-5 h-5 text-primary" />
                    <h2 className="text-lg md:text-xl font-bold text-gray-900">Descrição</h2>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="px-4 md:px-6 pb-6">
                  {loading ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="w-6 h-6 animate-spin text-primary" />
                    </div>
                  ) : edital?.descricao && edital.descricao !== "Não informado" ? (
                    <div className="prose prose-sm prose-blue max-w-none text-gray-700">
                      <ReactMarkdown
                        components={{
                          h1: ({ node, ...props }) => <h1 className="text-2xl font-bold mb-4 text-gray-900" {...props} />,
                          h2: ({ node, ...props }) => <h2 className="text-xl font-bold mb-3 text-gray-900" {...props} />,
                          h3: ({ node, ...props }) => <h3 className="text-lg font-semibold mb-2 text-gray-900" {...props} />,
                          p: ({ node, ...props }) => <div className="mb-4 leading-relaxed" {...props} />,
                          ul: ({ node, ...props }) => <ul className="list-disc list-inside mb-4 space-y-1" {...props} />,
                          ol: ({ node, ...props }) => <ol className="list-decimal list-inside mb-4 space-y-1" {...props} />,
                          li: ({ node, ...props }) => <li className="ml-4" {...props} />,
                          strong: ({ node, ...props }) => <strong className="font-semibold text-gray-900" {...props} />,
                          em: ({ node, ...props }) => <em className="italic" {...props} />,
                          code: ({ node, ...props }) => (
                            <code className="bg-gray-100 px-1 py-0.5 rounded text-sm font-mono" {...props} />
                          ),
                          blockquote: ({ node, ...props }) => (
                            <blockquote className="border-l-4 border-primary pl-4 italic my-4" {...props} />
                          ),
                          a: ({ node, ...props }) => (
                            <a className="text-primary hover:text-primary/80 underline" target="_blank" rel="noopener noreferrer" {...props} />
                          ),
                        }}
                      >
                        {normalizeJsonLikeToMarkdown(edital.descricao as any)}
                      </ReactMarkdown>
                    </div>
                  ) : (
                    <div className="text-gray-500 italic">Descrição não disponível.</div>
                  )}
                </AccordionContent>
              </AccordionItem>

              {/* Critérios de Elegibilidade */}
              <AccordionItem value="elegibilidade" className="bg-white rounded-md shadow-sm border border-border">
                <AccordionTrigger className="px-4 md:px-6 py-4 hover:no-underline">
                  <div className="flex items-center gap-3">
                    <Shield className="w-5 h-5 text-primary" />
                    <h2 className="text-lg md:text-xl font-bold text-gray-900">Critérios de Elegibilidade</h2>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="px-4 md:px-6 pb-6">
                  {loading ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="w-6 h-6 animate-spin text-primary" />
                    </div>
                  ) : edital?.criterios_elegibilidade && edital.criterios_elegibilidade !== 'Não informado' ? (
                    <div className="prose prose-sm prose-blue max-w-none text-gray-700">
                      <ReactMarkdown
                        components={{
                          h1: ({node, ...props}) => <h1 className="text-2xl font-bold mb-4 text-gray-900" {...props} />,
                          h2: ({node, ...props}) => <h2 className="text-xl font-bold mb-3 text-gray-900" {...props} />,
                          h3: ({node, ...props}) => <h3 className="text-lg font-semibold mb-2 text-gray-900" {...props} />,
                          p: ({node, ...props}) => <div className="mb-4 leading-relaxed" {...props} />,
                          ul: ({node, ...props}) => <ul className="list-disc list-inside mb-4 space-y-1" {...props} />,
                          ol: ({node, ...props}) => <ol className="list-decimal list-inside mb-4 space-y-1" {...props} />,
                          li: ({node, ...props}) => <li className="ml-4" {...props} />,
                          strong: ({node, ...props}) => <strong className="font-semibold text-gray-900" {...props} />,
                          em: ({node, ...props}) => <em className="italic" {...props} />,
                          code: ({node, ...props}) => <code className="bg-gray-100 px-1 py-0.5 rounded text-sm font-mono" {...props} />,
                          blockquote: ({node, ...props}) => <blockquote className="border-l-4 border-primary pl-4 italic my-4" {...props} />,
                          a: ({node, ...props}) => <a className="text-primary hover:text-primary/80 underline" target="_blank" rel="noopener noreferrer" {...props} />,
                        }}
                      >
                        {normalizeJsonLikeToMarkdown(edital.criterios_elegibilidade as any)}
                      </ReactMarkdown>
                    </div>
                  ) : (
                    <div className="text-gray-500 italic">
                      Critérios de elegibilidade não foram extraídos ainda ou não estão disponíveis.
                    </div>
                  )}
                </AccordionContent>
              </AccordionItem>

              {/* Sobre o Programa */}
              <AccordionItem value="sobre-programa" className="bg-white rounded-md shadow-sm border border-border">
                <AccordionTrigger className="px-4 md:px-6 py-4 hover:no-underline">
                  <div className="flex items-center gap-3">
                    <FileText className="w-5 h-5 text-primary" />
                    <h2 className="text-lg md:text-xl font-bold text-gray-900">Sobre o Programa</h2>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="px-4 md:px-6 pb-6">
                  {loading ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="w-6 h-6 animate-spin text-primary" />
                    </div>
                  ) : edital?.sobre_programa && edital.sobre_programa !== 'Não informado' ? (
                    <div className="prose prose-sm prose-blue max-w-none text-gray-700">
                      <ReactMarkdown
                        components={{
                          h1: ({node, ...props}) => <h1 className="text-2xl font-bold mb-4 text-gray-900" {...props} />,
                          h2: ({node, ...props}) => <h2 className="text-xl font-bold mb-3 text-gray-900" {...props} />,
                          h3: ({node, ...props}) => <h3 className="text-lg font-semibold mb-2 text-gray-900" {...props} />,
                          p: ({node, ...props}) => <div className="mb-4 leading-relaxed" {...props} />,
                          ul: ({node, ...props}) => <ul className="list-disc list-inside mb-4 space-y-1" {...props} />,
                          ol: ({node, ...props}) => <ol className="list-decimal list-inside mb-4 space-y-1" {...props} />,
                          li: ({node, ...props}) => <li className="ml-4" {...props} />,
                          strong: ({node, ...props}) => <strong className="font-semibold text-gray-900" {...props} />,
                          em: ({node, ...props}) => <em className="italic" {...props} />,
                          code: ({node, ...props}) => <code className="bg-gray-100 px-1 py-0.5 rounded text-sm font-mono" {...props} />,
                          blockquote: ({node, ...props}) => <blockquote className="border-l-4 border-primary pl-4 italic my-4" {...props} />,
                          a: ({node, ...props}) => <a className="text-primary hover:text-primary/80 underline" target="_blank" rel="noopener noreferrer" {...props} />,
                        }}
                      >
                        {normalizeJsonLikeToMarkdown(edital.sobre_programa as any)}
                      </ReactMarkdown>
                    </div>
                  ) : (
                    <div className="text-gray-500 italic">
                      Informações sobre o programa não foram extraídas ainda ou não estão disponíveis.
                    </div>
                  )}
                </AccordionContent>
              </AccordionItem>

              {/* Arquivos do Edital */}
              <AccordionItem value="arquivos" className="bg-white rounded-md shadow-sm border border-border">
                <AccordionTrigger className="px-4 md:px-6 py-4 hover:no-underline">
                  <div className="flex items-center gap-3">
                    <FileText className="w-5 h-5 text-primary" />
                    <h2 className="text-lg md:text-xl font-bold text-gray-900">Arquivos do Edital</h2>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="px-4 md:px-6 pb-6">
                  {loadingPdfs ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="w-6 h-6 animate-spin text-primary" />
                    </div>
                  ) : pdfs.length === 0 ? (
                    <div className="text-center py-8 text-gray-500">
                      {edital?.link ? (
                        <div className="space-y-3">
                          <p>Nenhum arquivo disponível no sistema.</p>
                          <Button
                            variant="outline"
                            onClick={() => window.open(edital.link || '', '_blank')}
                            className="mt-2"
                          >
                            <Download className="w-4 h-4 mr-2" />
                            Abrir link do edital
                          </Button>
                        </div>
                      ) : (
                        <p>Nenhum arquivo disponível para este edital.</p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {pdfs.map((pdf) => (
                        <div
                          key={pdf.id}
                          className="flex items-center justify-between p-4 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
                        >
                          <div className="flex items-center gap-3 flex-1 min-w-0">
                            <FileText className="w-5 h-5 text-primary flex-shrink-0" />
                            <div className="flex-1 min-w-0">
                              <div className="font-medium text-gray-900 truncate">
                                {pdf.nome_arquivo}
                              </div>
                              <div className="text-sm text-gray-500">
                                {formatFileSize(pdf.tamanho_bytes)}
                                {pdf.tipo_mime && ` • ${pdf.tipo_mime}`}
                              </div>
                            </div>
                          </div>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleDownloadPdf(pdf)}
                            className="ml-4 flex-shrink-0"
                          >
                            <Download className="w-4 h-4 mr-2" />
                            Baixar
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </div>

          {/* Sidebar */}
          <div className="space-y-4 md:space-y-6">
            {/* Chat Agent - Floating Bubble */}
            {editalId && <EditalChat editalId={editalId} />}

            {/* Actions */}
            <div className="bg-white rounded-md p-4 md:p-6 shadow-sm border border-border">
              <h3 className="text-base md:text-lg font-bold text-gray-900 mb-4">Ações</h3>
              <div className="space-y-3">
                {!canGenerateProposta && !entitlementsLoading && (
                  <UpgradePlanBanner
                    compact
                    message={subscriptionUpgradeMessage("propostas")}
                  />
                )}
                <Button 
                  className="w-full bg-primary hover:bg-primary/90"
                  onClick={handleGerarPropostaClick}
                  disabled={gerandoProposta || !user || entitlementsLoading}
                >
                  {gerandoProposta ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Gerando...
                    </>
                  ) : canGenerateProposta ? (
                    <>
                  <Sparkles className="w-4 h-4 mr-2" />
                  <span className="hidden sm:inline">Gerar proposta com IA</span>
                  <span className="sm:hidden">Gerar proposta</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4 mr-2" />
                      Assinar Pro para gerar
                    </>
                  )}
                </Button>
                {canGenerateProposta && (
                  <p className="text-xs text-gray-600">
                    {projetoOrigem ? (
                      <>
                        A IA vai escrever a partir do projeto{" "}
                        <Link href={`/projetos/${projetoOrigem.id}`} className="font-medium text-primary underline underline-offset-2">
                          {projetoOrigem.titulo}
                        </Link>
                        .
                      </>
                    ) : (
                      <>
                        A IA escreve a proposta do zero com o seu{" "}
                        <Link href="/perfil" className="font-medium text-primary underline underline-offset-2">
                          perfil
                        </Link>
                        , o texto do edital e referências da internet.{" "}
                        <button
                          type="button"
                          className="font-medium text-primary underline underline-offset-2 disabled:opacity-50"
                          onClick={abrirSeletorProjeto}
                          disabled={gerandoProposta}
                        >
                          Usar um dos meus projetos
                        </button>
                      </>
                    )}
                  </p>
                )}
                <div className="space-y-2">
                  <Button 
                    variant="outline" 
                    className="w-full"
                    onClick={handleCompartilhar}
                  >
                    <Send className={`w-4 h-4 mr-2 flex-shrink-0 ${linkCopiado ? "text-primary" : ""}`} />
                    {linkCopiado ? "Link copiado!" : "Compartilhar"}
                  </Button>
                  {linkCopiado && (
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1 text-primary border-border hover:bg-secondary"
                        onClick={handleCompartilharWhatsApp}
                      >
                        WhatsApp
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1 text-primary border-border hover:bg-secondary"
                        onClick={handleCompartilharEmail}
                      >
                        Email
                </Button>
                    </div>
                  )}
                </div>
              </div>
            </div>


          </div>
        </div>
      </div>

      <Dialog open={seletorProjetoAberto} onOpenChange={setSeletorProjetoAberto}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Gerar proposta a partir de qual projeto?</DialogTitle>
            <DialogDescription>
              A IA reescreve as seções do projeto escolhido seguindo as regras deste edital.
            </DialogDescription>
          </DialogHeader>
          {projetosUsuario === null ? (
            <div className="flex items-center justify-center py-8 text-sm text-gray-600">
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              Carregando seus projetos…
            </div>
          ) : projetosErro ? (
            <div className="py-4 text-sm text-gray-700">
              Não foi possível carregar seus projetos.{" "}
              <button type="button" className="font-medium text-primary underline underline-offset-2" onClick={abrirSeletorProjeto}>
                Tentar de novo
              </button>
            </div>
          ) : projetosUsuario.length === 0 ? (
            <p className="py-4 text-sm text-gray-700">
              Você ainda não tem projetos. Crie um (a partir de um PDF, de uma descrição ou à mão): ao salvar, você volta para este edital com o projeto já escolhido. Ou feche esta janela e use “Gerar proposta com IA” para a IA escrever do zero.
            </p>
          ) : (
            <ul className="max-h-80 overflow-y-auto divide-y divide-[color:var(--institutional-line)] border border-[color:var(--institutional-line)] rounded-md">
              {projetosUsuario.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className="w-full text-left px-4 py-3 hover:bg-secondary focus-visible:bg-secondary focus-visible:outline-none"
                    onClick={() => escolherProjeto(p)}
                  >
                    <span className="block font-medium text-gray-900 break-words">{p.titulo}</span>
                    <span className="block text-xs text-gray-600 mt-0.5">
                      {[p.area, p.status === "rascunho" ? "Rascunho" : null].filter(Boolean).join(" · ") || "Projeto"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <DialogFooter className="sm:justify-between gap-2">
            <Button variant="ghost" onClick={() => setSeletorProjetoAberto(false)}>
              Cancelar
            </Button>
            <Link href={`/projetos/novo?edital=${encodeURIComponent(editalId)}`}>
              <Button variant="outline">Criar novo projeto</Button>
            </Link>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
