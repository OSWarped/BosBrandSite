import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SignInForm } from "@/components/admin/SignInForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import { currentAdmin } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Sign in" };

export default function AdminLoginPage() {
  return (
    <>
      <PageHeader eyebrow="Admin" title="Sign in" />
      <Container className="max-w-md py-16">
        <Suspense fallback={null}>
          <AlreadySignedIn />
        </Suspense>
        <SignInForm />
      </Container>
    </>
  );
}

/** Someone already signed in goes straight to the admin home. */
async function AlreadySignedIn() {
  if (await currentAdmin()) redirect("/admin");
  return null;
}
