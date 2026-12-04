import { redirect } from "next/navigation";

/** Passwords were replaced by emailed sign-in codes; old links go to sign-in. */
export default async function ForgotPage({ params }: PageProps<"/c/[slug]/forgot">) {
  const { slug } = await params;
  redirect(`/c/${slug}/login`);
}
