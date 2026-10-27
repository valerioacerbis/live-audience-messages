import { ReviewConsole } from "@/components/admin/ReviewConsole";
import { requireAccountWithEvent } from "../authGate";

export default async function AdminReviewPage() {
  await requireAccountWithEvent();

  return (
    <main className="mx-auto w-full max-w-lg px-4 py-6">
      <ReviewConsole />
    </main>
  );
}
