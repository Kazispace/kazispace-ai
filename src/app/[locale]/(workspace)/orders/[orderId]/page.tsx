"use client";

import { OrderView } from "@/components/billing/order-view";

interface OrderPageProps {
  params: { locale: string; orderId: string };
}

/** The payment screen and what follows it (KAZI-1650; the view itself is `OrderView`, shared with the return page). */
export default function OrderPage({ params }: OrderPageProps) {
  return <OrderView locale={params.locale} orderId={params.orderId} />;
}
