import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { listDocuments } from "@/lib/documents";
import { AppHeader } from "@/components/AppHeader";
import { Dashboard } from "@/components/Dashboard";

export default async function HomePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const docs = await listDocuments(user.id);
  return (
    <>
      <AppHeader user={user} />
      <Dashboard initial={docs} />
    </>
  );
}
