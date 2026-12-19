import { Suspense } from "react";
import AskForm from "./AskForm";
import { coveredCafes } from "./coverage";

type Props = { searchParams: Promise<{ cafe?: string | string[] }> };

async function CoveredForm({ searchParams }: Props) {
  const [cafes, { cafe }] = await Promise.all([coveredCafes(), searchParams]);
  const selected = typeof cafe === "string" && cafes?.includes(cafe) ? cafe : "";
  return <AskForm key={selected} cafes={cafes} selected={selected} />;
}

export default function Ask(props: Props) {
  return <Suspense fallback={<main role="status">Loading café coverage…</main>}>
    <CoveredForm {...props} />
  </Suspense>;
}
