import "../src/lib/load-env";
import { closeDatabase } from "../src/db";
import { cleanupExpiredRentals } from "../src/services/booking";

async function main() {
  const { cutoffDate, deletedCount } = await cleanupExpiredRentals(2);
  console.log(
    `Cleaned up ${deletedCount} expired rental(s) with end_date < ${cutoffDate}.`,
  );
}

main()
  .catch((error) => {
    console.error("Failed to clean up expired rentals:", error);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
