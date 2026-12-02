import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { LoadingScreen } from "@/components/LoadingScreen";

export default function AuthCallback() {
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    const finish = async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const hash = new URLSearchParams(window.location.hash.slice(1));
        if (params.has("error") || hash.has("error")) throw new Error("Invalid callback");
        // O cliente com detectSessionInUrl conclui a troca PKCE antes de getSession.
        const { data, error } = await supabase.auth.getSession();
        if (error || !data.session) throw error ?? new Error("Missing session");
        if (active) navigate("/login", { replace: true });
      } catch {
        if (active) navigate("/login", {
          replace: true,
          state: { authError: "O link de confirmação é inválido ou expirou. Tente entrar ou solicite um novo link." },
        });
      }
    };
    finish();
    return () => { active = false; };
  }, [navigate]);

  return <LoadingScreen message="Confirmando seu acesso..." />;
}
