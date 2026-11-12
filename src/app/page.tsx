import { BRAND } from "@/shared/brand";

// Placeholder until the public feed (step C). Logged-out screens have no tab bar or floating post button.
export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
      <h1 className="text-4xl font-semibold">{BRAND.name}</h1>
      <p className="text-base">{BRAND.japaneseName}</p>
      <p className="text-sm">{BRAND.subtitle}</p>
    </main>
  );
}
