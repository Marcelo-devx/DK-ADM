import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

const INTERVAL_MS = 5 * 60 * 1000;

async function ping() {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    await supabase.functions.invoke("keep-alive", {
      body: { source: "dashboard_periodic" },
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
  } catch {
    // O aquecimento não deve interromper o uso do painel.
  }
}

export function useKeepAlive() {
  useEffect(() => {
    void ping();
    const timer = setInterval(() => void ping(), INTERVAL_MS);
    return () => clearInterval(timer);
  }, []);
}
