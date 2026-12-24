"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BackLink } from "@/components/navigation/back-link";
import { OrderView } from "@/components/billing/order-view";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { recalledRedirectOrder } from "@/lib/billing/checkout";

interface CheckoutReturnPageProps {
  params: { locale: string };
}

/**
 * The return page after the provider's payment page (KAZI-1756; kazispace-ui plans-and-checkout, "The redirect
 * screen", steps 3 and 4). The server is configured to send the browser to `/checkout/return`; the locale prefix is
 * added by the middleware, like every other path.
 *
 * **The return is not evidence of payment.** The provider appends values to the address; none of them is read. The
 * order this tab left to pay is taken from session storage and its own state decides what is shown, with the same
 * polling as the payment screen. With nothing remembered (another tab, cleared storage) the page says it cannot tell
 * which order, and never guesses one. Nothing here leaves for the provider's page, so a refresh cannot loop.
 */
export default function CheckoutReturnPage({ params }: CheckoutReturnPageProps) {
  const { locale } = params;
  const t = useTranslations("checkout");
  const tp = useTranslations("plans");
  // undefined: not read yet (session storage is only there in the browser); null: nothing remembered.
  const [orderId, setOrderId] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    setOrderId(recalledRedirectOrder(typeof window !== "undefined" ? window.sessionStorage : null));
  }, []);

  if (orderId) return <OrderView locale={locale} orderId={orderId} returned />;

  return (
    <div className="h-full overflow-y-auto bg-gray-50">
      <div className="px-4 pt-2 max-w-content mx-auto">
        <BackLink href={`/${locale}/subscription`} label={tp("title")} />
      </div>
      <div className="pt-2 pb-6 px-4 max-w-md mx-auto" data-testid="checkout-return" data-state={orderId === null ? "no-order" : "reading"}>
        <Card>
          <CardContent className="p-5">
            {orderId === null ? (
              <>
                <p className="text-sm text-gray-700" role="status" data-testid="return-no-order">{t("returnNoOrder")}</p>
                <Link href={`/${locale}/payments`}>
                  <Button className="w-full min-h-[44px] mt-4">{t("viewPayments")}</Button>
                </Link>
              </>
            ) : (
              <div aria-busy="true"><Skeleton className="h-32 w-full" /></div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
