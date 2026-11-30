import { useEffect } from "react";
import { useLocation, useRoute } from "wouter";

/** O assistente vive na guia "Assistente" do Painel; links antigos (/assistente/:id) caem lá. */
export default function Assistente() {
  const [, setLocation] = useLocation();
  const [, params] = useRoute("/assistente/:id");
  useEffect(() => {
    const c = params?.id ? `&c=${encodeURIComponent(params.id)}` : "";
    setLocation(`/dashboard?aba=assistente${c}`, { replace: true });
  }, [params?.id, setLocation]);
  return null;
}
