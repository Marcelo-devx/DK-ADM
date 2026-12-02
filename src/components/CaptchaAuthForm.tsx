import { useRef, useState, type FormEvent } from "react";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { AuthApiError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2 } from "lucide-react";

type View = "sign_in" | "sign_up" | "forgotten_password";
const SITE_KEY = "0x4AAAAAAGc-C9ZB-iF4IvFW";

export function CaptchaAuthForm({ initialError }: { initialError?: string }) {
  const [view, setView] = useState<View>(() => {
    if (window.location.hash === "#auth-sign-up") return "sign_up";
    if (window.location.hash === "#auth-forgot-password") return "forgotten_password";
    return "sign_in";
  });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError ?? "");
  const [message, setMessage] = useState("");
  const [captchaError, setCaptchaError] = useState("");
  const [widgetKey, setWidgetKey] = useState(0);
  const widget = useRef<TurnstileInstance>(null);
  const submitting = useRef(false);

  const changeView = (next: View) => {
    setView(next);
    setPassword("");
    setError("");
    setMessage("");
    setToken(null);
    setCaptchaError("");
    setWidgetKey((value) => value + 1);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting.current) return;
    if (!token || widget.current?.isExpired()) {
      setToken(null);
      setError("Conclua a verificação de segurança antes de continuar.");
      widget.current?.reset();
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    const captchaToken = token;
    setToken(null);
    try {
      if (view === "sign_in") {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(), password, options: { captchaToken },
        });
        if (error) throw error;
      } else if (view === "sign_up") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(), password,
          options: {
            captchaToken,
            emailRedirectTo: new URL("/auth/callback", window.location.origin).href,
          },
        });
        if (error) throw error;
        if (!data.session) setMessage("Confira seu e-mail para confirmar o cadastro e acessar sua conta.");
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          captchaToken,
          redirectTo: new URL("/reset-password", window.location.origin).href,
        });
        if (error) throw error;
        setMessage("Se houver uma conta para esse e-mail, você receberá as instruções de recuperação.");
      }
    } catch (error) {
      if (error instanceof AuthApiError) {
        if (error.code === "invalid_credentials") setError("E-mail ou senha incorretos.");
        else if (error.code === "captcha_failed" || error.message.toLowerCase().includes("captcha")) {
          setError("A verificação de segurança não foi aceita. Conclua um novo CAPTCHA e tente novamente.");
        } else setError(error.message);
      } else {
        setError("Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.");
      }
    } finally {
      submitting.current = false;
      setBusy(false);
      // Cada tentativa consome o token, inclusive quando a autenticação falha.
      setToken(null);
      widget.current?.reset();
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <h2 className="text-lg font-semibold text-slate-900">
        {view === "sign_in" ? "Entrar" : view === "sign_up" ? "Criar conta" : "Recuperar senha"}
      </h2>
      <div className="space-y-2">
        <Label htmlFor="auth-email">E-mail</Label>
        <Input id="auth-email" type="email" autoComplete="email" required value={email}
          disabled={busy} onChange={(event) => setEmail(event.target.value)} />
      </div>
      {view !== "forgotten_password" && (
        <div className="space-y-2">
          <Label htmlFor="auth-password">Senha</Label>
          <Input id="auth-password" type="password" required value={password}
            autoComplete={view === "sign_in" ? "current-password" : "new-password"}
            disabled={busy} onChange={(event) => setPassword(event.target.value)} />
        </div>
      )}
      <div className="space-y-2">
        <Turnstile key={widgetKey} ref={widget} siteKey={SITE_KEY}
          options={{ theme: "light", size: "flexible", language: "pt-br" }}
          onSuccess={(value) => { setToken(value); setCaptchaError(""); }}
          onExpire={() => setToken(null)}
          onTimeout={() => { setToken(null); setCaptchaError("A verificação expirou. Tente novamente."); }}
          onError={(code) => {
            setToken(null);
            setCaptchaError(code === "110200"
              ? `Domínio não autorizado no Turnstile: ${window.location.hostname}.`
              : `Não foi possível verificar sua segurança (código ${code}). Confira a conexão ou os bloqueadores.`);
          }}
          onUnsupported={() => { setToken(null); setCaptchaError("Seu navegador não suporta a verificação. Tente outro navegador atualizado."); }}
          scriptOptions={{ onError: () => {
            setToken(null);
            setCaptchaError("Não foi possível carregar o CAPTCHA. Libere challenges.cloudflare.com e recarregue a página.");
          } }}
        />
        {captchaError && (
          <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            <p>{captchaError}</p>
            <Button type="button" variant="outline" size="sm" className="mt-2" disabled={busy}
              onClick={() => { setToken(null); setCaptchaError(""); setWidgetKey((value) => value + 1); }}>
              Tentar novamente
            </Button>
          </div>
        )}
      </div>
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
      <Button type="submit" className="w-full bg-emerald-500 hover:bg-emerald-600" disabled={busy || !token}>
        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {view === "sign_in" ? "Entrar" : view === "sign_up" ? "Criar conta" : "Enviar link de recuperação"}
      </Button>
      <div className="flex flex-col items-center gap-2">
        {view === "sign_in" ? <>
          <Button type="button" variant="link" disabled={busy} onClick={() => changeView("forgotten_password")}>Esqueci minha senha</Button>
          <Button type="button" variant="link" disabled={busy} onClick={() => changeView("sign_up")}>Não tem uma conta? Criar conta</Button>
        </> : (
          <Button type="button" variant="link" disabled={busy} onClick={() => changeView("sign_in")}>Voltar para entrar</Button>
        )}
      </div>
    </form>
  );
}
