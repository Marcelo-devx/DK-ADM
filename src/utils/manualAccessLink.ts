const VERIFY_URL = "https://jrlozhhvwqfmjtkmvukf.supabase.co/auth/v1/verify";

export function validateManualAccessLink(value: unknown, origin: string): string {
  if (typeof value !== "string") throw new Error("Link de acesso inválido.");
  const link = new URL(value);
  const verify = new URL(VERIFY_URL);
  const redirect = link.searchParams.get("redirect_to");
  if (link.origin !== verify.origin || link.pathname !== verify.pathname ||
      link.username || link.password || link.hash ||
      link.searchParams.getAll("redirect_to").length !== 1 ||
      link.searchParams.getAll("type").length !== 1 ||
      link.searchParams.get("type") !== "magiclink" ||
      !link.searchParams.get("token") || !redirect) {
    throw new Error("Link de acesso inválido.");
  }
  const callback = new URL(redirect);
  if (callback.origin !== origin || callback.username || callback.password ||
      !["/meus-pedidos", "/auth/callback"].includes(callback.pathname) ||
      callback.search || callback.hash) {
    throw new Error("Destino do acesso não autorizado.");
  }
  return link.href;
}
