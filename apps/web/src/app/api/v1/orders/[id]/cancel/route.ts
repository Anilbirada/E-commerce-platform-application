import { NextRequest, NextResponse } from "next/server";
import { buildCookieOptions } from "@/lib/authRegistry";
import {
  CANCELLABLE_STATUSES,
  encodeOrdersCookie,
  ORDERS_COOKIE,
  readAllOrders,
  rememberOrderInMemory,
} from "@/lib/orderStore";
import { resolveAuthenticatedCustomerId } from "@/lib/wishlistStore";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const customerId = await resolveAuthenticatedCustomerId(req);
  if (!customerId) {
    return NextResponse.json({ detail: "Please sign in to cancel an order." }, { status: 401 });
  }

  const { id } = await context.params;
  const orderId = Number(id);
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const reason = String(body.reason || "").trim();
  const note = body.note ? String(body.note).trim() : null;
  if (!reason) {
    return NextResponse.json({ detail: "Please select a cancellation reason." }, { status: 400 });
  }

  const orders = await readAllOrders();
  const target = orders.find((o) => o.id === orderId);
  if (!target) {
    return NextResponse.json({ detail: "Order not found." }, { status: 404 });
  }

  const isStaff = customerId === 1;
  if (!isStaff && target.customer_id !== customerId && target.customer_id !== 0) {
    return NextResponse.json(
      { detail: "You are not authorized to cancel this order." },
      { status: 403 }
    );
  }

  if (target.order_status === "cancelled") {
    return NextResponse.json(
      { detail: "This order has already been cancelled." },
      { status: 400 }
    );
  }

  if (!CANCELLABLE_STATUSES.has(target.order_status)) {
    return NextResponse.json(
      {
        detail: `Orders in '${target.order_status}' status cannot be cancelled directly. Please initiate a return after delivery.`,
      },
      { status: 400 }
    );
  }

  const refundStatus =
    target.payment_status === "paid" ? "initiated" : "not_applicable";

  const updatedOrder = {
    ...target,
    order_status: "cancelled",
    cancellation_reason: reason,
    cancellation_note: note,
    cancelled_at: new Date().toISOString(),
    stock_restored: true,
    refund_status: refundStatus as "initiated" | "not_applicable",
  };

  rememberOrderInMemory(updatedOrder);
  const nextOrders = orders.map((o) => (o.id === orderId ? updatedOrder : o));

  const res = NextResponse.json({
    message:
      refundStatus === "initiated"
        ? "Order cancelled and refund initiated."
        : "Order cancelled successfully.",
    order: updatedOrder,
    order_status: updatedOrder.order_status,
    refund_status: updatedOrder.refund_status,
    stock_restored: updatedOrder.stock_restored,
  });
  res.cookies.set(ORDERS_COOKIE, encodeOrdersCookie(nextOrders), buildCookieOptions(60 * 60 * 24 * 30));
  return res;
}
