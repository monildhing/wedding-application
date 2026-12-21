import { redirect } from "next/navigation";
import { getAdmin, getCurrentGuest, getSession } from "@/lib/auth";

export default async function Home() {
  const { user } = await getSession();
  if (!user) redirect("/login");
  if (await getCurrentGuest()) redirect("/invite");
  if (await getAdmin()) redirect("/admin");
  redirect("/login?error=no_invitation");
}
