import { VIDEO_DB } from "../../scripts/video-data";
import { INSURANCE_PRODUCTS, type InsuranceProduct } from "../../src/lib/insurance";
import { PVI_ROUTE_FIELD, PVI_ROUTES, type PviRoute } from "../../src/lib/settingsForm";
import { db, pool } from "../../src/server/db/client";
import { settings } from "../../src/server/db/schema";
import { KEY } from "../../src/server/settings";

// Clip cần một loại bảo hiểm gửi API khác mặc định: chỉ ghi vào DB video, không đổi cài đặt của DB local.
if (new URL(process.env.DATABASE_URL!).pathname !== `/${VIDEO_DB}`)
  throw new Error(`Chỉ đổi công tắc API PVI trên DB ${VIDEO_DB}.`);

const [product, route] = process.argv.slice(2);
if (
  !INSURANCE_PRODUCTS.includes(product as InsuranceProduct) ||
  !PVI_ROUTES.includes(route as PviRoute)
)
  throw new Error("Cách dùng: video-pvi-route.ts <motorbike|electric|student> <api|manual>");

const key = KEY[PVI_ROUTE_FIELD[product as InsuranceProduct]];
await db
  .insert(settings)
  .values({ key, value: route })
  .onConflictDoUpdate({ target: settings.key, set: { value: route } });
console.log(`[video] ${key} = ${route}`);
await pool.end();
