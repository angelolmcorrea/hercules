import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/useAuth.ts";
import { listarTreinos } from "../treinos/treinos.api.ts";
import { montarAcesso } from "./acesso.ts";

export function useAcesso(): ReturnType<typeof montarAcesso> {
  const plano = useAuth((s) => s.plano);
  const { data: treinos } = useQuery({ queryKey: ["treinos"], queryFn: listarTreinos });
  return montarAcesso(plano, treinos, new Date());
}
