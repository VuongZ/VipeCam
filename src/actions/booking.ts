"use server";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { notifyNewBooking } from "@/lib/telegram";
import { createBooking } from "@/services/booking";
import { BookingError } from "@/services/booking-rules";
import { ZodError } from "zod";
export async function bookCamera(input: unknown) {
  try {
    const session = await getSession();
    if (!session) return { error: "Vui lòng đăng nhập trước khi đặt thuê." };
    const rental = await createBooking(session.user.id, input);
    await notifyNewBooking({
      rentalCode: rental.rentalCode,
      customerName: session.user.name,
      customerPhone: session.user.phone,
      customerEmail: session.user.email,
      cameraName: rental.item.cameraName,
      priceName: rental.item.priceName,
      quantity: rental.item.quantity,
      startDate: rental.startDate,
      endDate: rental.endDate,
      subtotal: rental.subtotal,
      deposit: rental.deposit,
      totalAmount: rental.totalAmount,
      note: rental.note,
    });
    revalidatePath("/rentals");
    revalidatePath("/admin");
    return { code: rental.rentalCode };
  } catch (error) {
    if (error instanceof ZodError) {
      return { error: error.issues[0].message };
    }
    if (error instanceof BookingError) {
      return { error: error.message };
    }
    console.error("[bookCamera] unexpected error:", error);
    return {
      error: "Đặt thuê không thành công. Vui lòng thử lại sau.",
    };
  }
}
