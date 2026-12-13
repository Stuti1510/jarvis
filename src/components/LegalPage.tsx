import Link from "next/link";

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#0B0D12] px-6 py-12 text-[#D6DCE6]">
      <div className="mx-auto max-w-[720px]">
        <Link href="/" className="font-mono text-xs tracking-[0.16em] text-[var(--accent)] hover:underline">
          ← JARVIS
        </Link>
        <h1 className="mt-6 text-3xl font-bold text-[#E8ECF2]">{title}</h1>
        <p className="mt-2 font-mono text-xs text-[#A3ACBD]">Last updated {updated}</p>
        <div className="legal mt-8 flex flex-col gap-5 text-[15px] leading-7">{children}</div>
      </div>
    </div>
  );
}
