import { useState, useEffect, useMemo } from "react";
import { Link, useLocation } from "wouter";
import { 
  ArrowLeft, FileText, Clock, CheckCircle2, Send, AlertCircle,
  Edit3, Trash2, Download, Eye, Sparkles, Calendar, DollarSign,
  TrendingUp, MessageSquare, Users, Loader2, FolderKanban
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useUserProfile } from "@/hooks/useUserProfile";
import { useActiveEmpresa } from "@/contexts/ActiveEmpresaProvider";
import { useSubscriptionEntitlements } from "@/hooks/useSubscriptionEntitlements";
import { subscriptionUpgradeMessage } from "@/lib/subscriptionEntitlements";
import { fetchPropostas, deleteProposta, type Proposta, type StatusProposta } from "@/lib/propostasApi";
import { createProjetoFromProposta } from "@/lib/projetosApi";
import { formatValorProjeto } from "@/lib/editalFormatters";
import Header from "@/components/Header";

interface PropostaDisplay extends Proposta {
  editalTitulo: string;
  orgao: string;
  valor: string;
}

export default function MinhasPropostas() {
  const { user, loading: authLoading } = useAuth();
  const { profile } = useUserProfile();
  const { activeEmpresaId, isConsultor, setActiveEmpresa } = useActiveEmpresa();
  const { canUsePropostas } = useSubscriptionEntitlements();
  const [location, setLocation] = useLocation();
  const [filtroStatus, setFiltroStatus] = useState<StatusProposta | "todos">("todos");
  const [propostas, setPropostas] = useState<PropostaDisplay[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingProjetoId, setSavingProjetoId] = useState<string | null>(null);

  const empresaFilter = useMemo(() => {
    if (typeof window === "undefined") return null;
    const fromUrl = new URLSearchParams(window.location.search).get("empresa_id");
    if (fromUrl) return fromUrl;
    if (isConsultor) return activeEmpresaId;
    return null;
  }, [location, isConsultor, activeEmpresaId]);

  useEffect(() => {
    if (empresaFilter) setActiveEmpresa(empresaFilter);
  }, [empresaFilter, setActiveEmpresa]);

  const getStatusBadge = (status: StatusProposta) => {
    switch (status) {
      case "rascunho":
        return <Badge variant="outline" className="bg-gray-100">📝 Rascunho</Badge>;
      case "em_redacao":
        return <Badge className="bg-secondary text-primary border-border">✍️ Em Redação</Badge>;
      case "revisao":
        return <Badge className="bg-yellow-100 text-yellow-700 border-yellow-200">🔍 Em Revisão</Badge>;
      case "submetida":
        return <Badge className="bg-secondary text-primary border-border">📤 Submetida</Badge>;
      case "aprovada":
        return <Badge className="bg-green-100 text-green-700 border-green-200">✅ Aprovada</Badge>;
      case "rejeitada":
        return <Badge className="bg-red-100 text-red-700 border-red-200">❌ Rejeitada</Badge>;
      default:
        return <Badge variant="outline">Status desconhecido</Badge>;
    }
  };

  const getStatusIcon = (status: StatusProposta) => {
    switch (status) {
      case "rascunho":
        return <FileText className="w-5 h-5 text-gray-500" />;
      case "em_redacao":
        return <Edit3 className="w-5 h-5 text-primary" />;
      case "revisao":
        return <AlertCircle className="w-5 h-5 text-yellow-600" />;
      case "submetida":
        return <Send className="w-5 h-5 text-primary" />;
      case "aprovada":
        return <CheckCircle2 className="w-5 h-5 text-primary" />;
      case "rejeitada":
        return <AlertCircle className="w-5 h-5 text-red-600" />;
    }
  };

  useEffect(() => {
    if (!authLoading && !user) {
      setLocation(`/login?redirect=${encodeURIComponent("/minhas-propostas")}`);
    }
  }, [authLoading, user, setLocation]);

  // Carregar propostas do banco
  useEffect(() => {
    async function loadPropostas() {
      if (!user) {
        // Logout com a página aberta: não deixar as propostas da conta anterior na tela.
        setPropostas([]);
        setLoading(false);
        return;
      }
      if (isConsultor && !empresaFilter) {
        setPropostas([]);
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        const data = await fetchPropostas(user.id, empresaFilter);
        
        // Converter para formato de exibição
        const propostasDisplay: PropostaDisplay[] = data.map((p) => ({
          ...p,
          editalTitulo: p.edital_titulo || "Sem título",
          orgao: p.edital_orgao || "Não informado",
          valor: formatValorProjeto(p.edital_valor).display,
        }));

        setPropostas(propostasDisplay);
      } catch (error) {
        console.error("Erro ao carregar propostas:", error);
        toast.error("Erro ao carregar propostas");
      } finally {
        setLoading(false);
      }
    }

    void loadPropostas();
  }, [user, empresaFilter, isConsultor]);

  const propostasFiltradas = propostas.filter(p => 
    filtroStatus === "todos" || p.status === filtroStatus
  );

  const handleContinuarRedacao = (id: string) => {
    if (!canUsePropostas) {
      toast.error(subscriptionUpgradeMessage("propostas"));
      setLocation("/planos");
      return;
    }
    window.location.href = `/propostas/${id}`;
  };

  const handleExcluir = async (id: string) => {
    if (!user) return;
    
    if (!confirm("Tem certeza que deseja excluir esta proposta?")) {
      return;
    }

    try {
      await deleteProposta(id, user.id);
      setPropostas(propostas.filter(p => p.id !== id));
      toast.success("Proposta excluída com sucesso");
    } catch (error) {
      console.error("Erro ao excluir proposta:", error);
      toast.error("Erro ao excluir proposta");
    }
  };

  const handleSalvarComoProjeto = async (proposta: PropostaDisplay) => {
    if (!user) return;
    setSavingProjetoId(proposta.id);
    try {
      const row = await createProjetoFromProposta(proposta, {
        area: profile?.area || null,
        publico_alvo: profile?.userType === "consultor" ? "empresa" : "pesquisador",
        empresa_id: proposta.empresa_id || empresaFilter || activeEmpresaId || null,
      });
      toast.success("Projeto criado a partir desta proposta");
      setLocation(`/projetos/${row.id}`);
    } catch (error) {
      console.error("Erro ao salvar como projeto:", error);
      toast.error(error instanceof Error ? error.message : "Erro ao criar projeto");
    } finally {
      setSavingProjetoId(null);
    }
  };

  // Formatar data de última atualização
  const formatUltimaAtualizacao = (data: string) => {
    const date = new Date(data);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffDays === 0) {
      const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
      if (diffHours === 0) {
        const diffMins = Math.floor(diffMs / (1000 * 60));
        return diffMins < 1 ? "Agora" : `Há ${diffMins} minuto(s)`;
      }
      return `Hoje, ${date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
    } else if (diffDays === 1) {
      return `Ontem, ${date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
    } else if (diffDays < 7) {
      return `Há ${diffDays} dia(s)`;
    } else {
      return date.toLocaleDateString('pt-BR');
    }
  };

  return (
    <div className="min-h-screen bg-[color:var(--background)]">
      <Header />
      <div className="container py-8">
        {/* Page Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 mb-2">Minhas Propostas</h1>
            <p className="text-gray-600">Acompanhe o progresso dos seus projetos</p>
          </div>
          <Link href="/dashboard">
            <Button className="bg-primary hover:bg-primary/90">
              <Sparkles className="w-4 h-4 mr-2" />
              Nova Proposta
            </Button>
          </Link>
        </div>
        {isConsultor && !empresaFilter ? (
          <div className="mb-6 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            Selecione uma empresa no topo ou em{" "}
            <Link href="/minhas-empresas" className="font-medium underline">
              Minhas empresas
            </Link>{" "}
            para ver as propostas deste workspace.
          </div>
        ) : null}
        {/* Loading State */}
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : (
          <>
        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 md:gap-4 mb-6 md:mb-8">
          <div className="institutional-surface rounded-md p-4">
            <div className="text-2xl font-bold text-gray-900">{propostas.length}</div>
            <div className="text-sm text-gray-600">Total de Propostas</div>
          </div>
          <div className="institutional-surface rounded-md p-4">
            <div className="text-2xl font-bold text-primary">
              {propostas.filter(p => p.status === "em_redacao").length}
            </div>
            <div className="text-sm text-gray-600">Em Redação</div>
          </div>
          <div className="institutional-surface rounded-md p-4">
            <div className="text-2xl font-bold text-yellow-700">
              {propostas.filter(p => p.status === "revisao").length}
            </div>
            <div className="text-sm text-yellow-600">Em Revisão</div>
          </div>
          <div className="institutional-surface rounded-md p-4">
            <div className="text-2xl font-bold text-primary">
              {propostas.filter(p => p.status === "submetida").length}
            </div>
            <div className="text-sm text-gray-600">Submetidas</div>
          </div>
          <div className="institutional-surface rounded-md p-4">
            <div className="text-2xl font-bold text-green-700">
              {propostas.filter(p => p.status === "aprovada").length}
            </div>
            <div className="text-sm text-gray-600">Aprovadas</div>
          </div>
        </div>

        {/* Filtros */}
        <div className="institutional-surface rounded-md p-3 md:p-4 mb-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-2">
            <span className="text-xs sm:text-sm font-medium text-gray-700 whitespace-nowrap">Filtrar por status:</span>
            <div className="flex flex-wrap items-center gap-2">
              <Button 
                variant={filtroStatus === "todos" ? "default" : "outline"}
                size="sm"
                onClick={() => setFiltroStatus("todos")}
                className="text-xs"
              >
                Todos
              </Button>
              <Button 
                variant={filtroStatus === "rascunho" ? "default" : "outline"}
                size="sm"
                onClick={() => setFiltroStatus("rascunho")}
                className="text-xs"
              >
                Rascunho
              </Button>
              <Button 
                variant={filtroStatus === "em_redacao" ? "default" : "outline"}
                size="sm"
                onClick={() => setFiltroStatus("em_redacao")}
                className="text-xs"
              >
                Em Redação
              </Button>
              <Button 
                variant={filtroStatus === "revisao" ? "default" : "outline"}
                size="sm"
                onClick={() => setFiltroStatus("revisao")}
                className="text-xs"
              >
                Em Revisão
              </Button>
              <Button 
                variant={filtroStatus === "submetida" ? "default" : "outline"}
                size="sm"
                onClick={() => setFiltroStatus("submetida")}
                className="text-xs"
              >
                Submetida
              </Button>
              <Button 
                variant={filtroStatus === "aprovada" ? "default" : "outline"}
                size="sm"
                onClick={() => setFiltroStatus("aprovada")}
                className="text-xs"
              >
                Aprovada
              </Button>
            </div>
          </div>
        </div>

        {/* Lista de Propostas */}
        <div className="space-y-4">
          {propostasFiltradas.length === 0 ? (
            <div className="institutional-surface rounded-md p-12 text-center">
              <FileText className="w-16 h-16 text-gray-400 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">Nenhuma proposta encontrada</h3>
              <p className="text-gray-600 mb-4">
                {filtroStatus === "todos" 
                  ? "Comece criando sua primeira proposta a partir de um edital no dashboard"
                  : `Você não tem propostas com status "${filtroStatus}"`
                }
              </p>
              <Link href="/dashboard">
                <Button className="bg-primary hover:bg-primary/90">
                  <Sparkles className="w-4 h-4 mr-2" />
                  Explorar Editais
                </Button>
              </Link>
            </div>
          ) : (
            propostasFiltradas.map((proposta) => (
              <div key={proposta.id} className="institutional-surface rounded-md p-6">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-start gap-4 flex-1">
                    <div className="p-3 bg-secondary rounded-sm border border-border">
                      {getStatusIcon(proposta.status)}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-2">
                        <h3 className="text-lg font-bold text-gray-900">{proposta.editalTitulo}</h3>
                        {getStatusBadge(proposta.status)}
                      </div>
                      <div className="flex items-center gap-4 text-sm text-gray-600 mb-3">
                        <div className="flex items-center gap-1">
                          <Users className="w-4 h-4" />
                          {proposta.orgao}
                        </div>
                        <div className="flex items-center gap-1">
                          <DollarSign className="w-4 h-4" />
                          {proposta.valor}
                        </div>
                        {/* Prazo removido - não está disponível no banco */}
                        <div className="flex items-center gap-1">
                          <Clock className="w-4 h-4" />
                          {formatUltimaAtualizacao(proposta.atualizado_em)}
                        </div>
                      </div>

                      {/* Progresso */}
                      <div className="mb-3">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-sm font-medium text-gray-700">Progresso</span>
                          <span className="text-sm font-bold text-primary">{proposta.progresso}%</span>
                        </div>
                        <Progress value={proposta.progresso} className="h-2" />
                      </div>

                      {/* Próxima Etapa */}
                      {proposta.proxima_etapa && (
                        <div className="bg-secondary rounded-sm p-3 border border-border">
                          <div className="flex items-start gap-2">
                            <TrendingUp className="w-4 h-4 text-primary mt-0.5" />
                            <div>
                              <div className="text-xs font-medium text-gray-900 mb-1">Próxima Etapa</div>
                              <div className="text-sm text-gray-700">{proposta.proxima_etapa}</div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Observações */}
                      {proposta.observacoes && (
                        <div className="mt-3 flex items-start gap-2 text-sm text-gray-600">
                          <MessageSquare className="w-4 h-4 mt-0.5" />
                          <span>{proposta.observacoes}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Ações */}
                <div className="flex items-center gap-2 pt-4 border-t border-gray-200">
                  {proposta.status === "rascunho" || proposta.status === "em_redacao" || proposta.status === "submetida" ? (
                    <Button 
                      className="bg-primary hover:bg-primary/90"
                      onClick={() => {
                        if (proposta.status === "submetida") {
                          toast.info("Você está editando uma proposta marcada como submetida. Se necessário, altere o status no editor para continuar a redação.");
                        }
                        handleContinuarRedacao(proposta.id);
                      }}
                    >
                      <Edit3 className="w-4 h-4 mr-2" />
                      {proposta.status === "submetida" ? "Editar Proposta" : "Continuar Redação"}
                    </Button>
                  ) : proposta.status === "revisao" ? (
                    <Button 
                      className="bg-primary hover:bg-primary/90"
                      onClick={() => handleContinuarRedacao(proposta.id)}
                    >
                      <AlertCircle className="w-4 h-4 mr-2" />
                      Revisar Proposta
                    </Button>
                  ) : null}
                  
                  <Link href={`/edital/${proposta.edital_id}`}>
                    <Button variant="outline">
                      <Eye className="w-4 h-4 mr-2" />
                      Ver Edital
                    </Button>
                  </Link>

                  <Button
                    variant="outline"
                    disabled={savingProjetoId === proposta.id}
                    onClick={() => void handleSalvarComoProjeto(proposta)}
                    title="Copia o texto desta proposta para um Projeto reutilizável (busca de outros editais)"
                  >
                    {savingProjetoId === proposta.id ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <FolderKanban className="w-4 h-4 mr-2" />
                    )}
                    Salvar como projeto
                  </Button>
                  
                  {proposta.status === "submetida" || proposta.status === "aprovada" ? (
                    <Button variant="outline">
                      <Download className="w-4 h-4 mr-2" />
                      Baixar Proposta
                    </Button>
                  ) : null}
                  
                  {proposta.status === "rascunho" && (
                    <Button 
                      variant="outline" 
                      className="text-red-600 hover:text-red-700 hover:bg-red-50"
                      onClick={() => handleExcluir(proposta.id)}
                    >
                      <Trash2 className="w-4 h-4 mr-2" />
                      Excluir
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
        </>
        )}
      </div>
    </div>
  );
}
