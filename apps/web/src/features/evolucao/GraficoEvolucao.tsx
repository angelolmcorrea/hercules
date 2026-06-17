import type { PontoEvolucao } from "@hercules/shared";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";

interface Props {
  pontos: PontoEvolucao[];
  chave: "cargaMax" | "um_rm" | "volume";
  titulo: string;
  unidade: string;
}

function dataCurta(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function dataCompleta(iso: string): string {
  const d = new Date(iso);
  return `${dataCurta(iso)}/${d.getFullYear()}`;
}

export function GraficoEvolucao({ pontos, chave, titulo, unidade }: Props) {
  const dados = pontos.map((p) => ({
    data: dataCurta(p.data),       // label curto no eixo X
    dataLonga: dataCompleta(p.data), // data com ano no tooltip
    valor: chave === "um_rm" ? Math.round(p[chave] * 10) / 10 : p[chave],
  }));

  return (
    <section className="px-5 pt-6">
      <h2 className="text-sm font-semibold text-neutral-300 pb-2">
        {titulo} <span className="text-neutral-500">({unidade})</span>
      </h2>
      <div className="h-44 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={dados} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
            <XAxis dataKey="data" tick={{ fontSize: 11, fill: "#a1a1aa" }} />
            <YAxis tick={{ fontSize: 11, fill: "#a1a1aa" }} width={40} />
            <Tooltip
              contentStyle={{ background: "#18181b", border: "1px solid #3f3f46", borderRadius: 8, fontSize: 12 }}
              labelStyle={{ color: "#e4e4e7" }}
              formatter={(v: unknown) => [`${v} ${unidade}`, titulo]}
              labelFormatter={(_label, payload) => payload?.[0]?.payload?.dataLonga ?? ""}
            />
            <Line type="monotone" dataKey="valor" stroke="#22d3ee" strokeWidth={2} dot={{ r: 3 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
