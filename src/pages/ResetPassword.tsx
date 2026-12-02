import { useEffect, useState } from "react";
import { Auth } from "@supabase/auth-ui-react";
import { ThemeSupa } from "@supabase/auth-ui-shared";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { LoadingScreen } from "@/components/LoadingScreen";

export default function ResetPassword() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [valid, setValid] = useState(false);

  useEffect(() => {
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "USER_UPDATED") navigate("/login", { replace: true });
    });
    const load = async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const hash = new URLSearchParams(window.location.hash.slice(1));
        if (params.has("error") || hash.has("error")) return;
        const { data, error } = await supabase.auth.getSession();
        if (active) setValid(!error && !!data.session);
      } catch {
        if (active) setValid(false);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; subscription.unsubscribe(); };
  }, [navigate]);

  if (loading) return <LoadingScreen message="Verificando o link de recuperação..." />;

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-8">
      <div className="w-full max-w-md space-y-6 rounded-3xl bg-white p-8 shadow-2xl">
        <h1 className="text-2xl font-semibold text-slate-900">Definir nova senha</h1>
        {valid ? (
          <Auth supabaseClient={supabase} view="update_password" providers={[]} theme="light"
            appearance={{ theme: ThemeSupa }} showLinks={false}
            redirectTo={new URL("/reset-password", window.location.origin).href} />
        ) : (
          <p role="alert" className="text-sm text-red-700">Este link é inválido ou expirou. Volte para entrar e solicite uma nova recuperação de senha.</p>
        )}
        <Link to="/login" className="inline-block text-sm text-slate-600 underline">Voltar para entrar</Link>
      </div>
    </div>
  );
}
