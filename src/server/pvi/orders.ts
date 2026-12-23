import type { insuranceOrders } from "../db/schema";
import { pviHmac, pviRequest, pviSign, PviError, requirePviConfig } from "./client";
import type { PviConfig } from "./config";
import { pviPeriod } from "./period";
import { formatDay, vietnamDay } from "@/lib/dates";
import { GENDER_LABEL, studentAddress, VEHICLE_TYPES } from "@/lib/insurance";

export type PviOrder = typeof insuranceOrders.$inferSelect;

// Giá trị mgst-app dùng cho mọi đơn. 270 là XE MAY KHAC; mức 5.000.000 và 2 người là phần người ngồi trên xe, bán kèm mọi đơn.
const VEHICLE_BRAND = "270";
const LIABILITY_PER_PERSON = 5_000_000;
const PASSENGERS = 2;
const ELECTRIC_TRADE = "TỰ DO";
const ELECTRIC_FEE_RATE = 0.25;
// Bảo hiểm HSSV 24/24.
const STUDENT_PRODUCT = "010301";
const STUDENT_TERM = "030202";
const STUDENT_PROGRAM = "CT01";
const MOTORBIKE_MINUTES_AHEAD = 20;
const ACCIDENT_MINUTES_AHEAD = 10;

// Chữ ký nối chuỗi rồi băm: một dấu cách thừa ở cuối là PVI trả -105.
const required = (value: string | null, label: string): string => {
  const v = (value ?? "").trim();
  if (!v) throw new Error(`thiếu ${label}`);
  return v;
};

const whole = (value: number, label: string): number => {
  // Tiền nằm trong chữ ký; số lẻ thì C# và JavaScript in ra hai chuỗi khác nhau.
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${label} phải là số nguyên dương`);
  return value;
};

// PVI từ chối ngày bắt đầu ở quá khứ, nên đơn chờ qua đêm bắt đầu từ ngày gửi; ngày kết thúc giữ nguyên.
export const startDateFor = (order: Pick<PviOrder, "startDate" | "endDate">, now: Date): string => {
  const today = vietnamDay(now);
  return order.startDate < today && today < order.endDate ? today : order.startDate;
};

export function motorbikePayload(config: PviConfig, o: PviOrder, now: Date) {
  const period = pviPeriod({ ...o, minutesAhead: MOTORBIKE_MINUTES_AHEAD, now });
  const plate = required(o.licensePlate, "biển số xe");
  const phone = required(o.phone, "SĐT");
  const email = config.certificateEmail;
  if (!VEHICLE_TYPES.some((v) => v.code === o.vehicleType))
    throw new Error("loại xe không có trong danh mục PVI");
  return {
    CpId: config.cpId,
    // MD5(Key + bien_kiemsoat + email + ma_user + so_dienthoai + nhan_hieu + loai_xe + nam_sanxuat); ma_user và nam_sanxuat rỗng.
    Sign: pviSign(config, [plate, email, "", phone, VEHICLE_BRAND, o.vehicleType, ""]),
    ma_giaodich: o.id,
    ten_nguoimua_bh: "",
    diachi_nguoimua_bh: "",
    ngay_dau: `${period.startDate} ${period.startTime}`,
    ngay_cuoi: `${period.endDate} ${period.endTime}`,
    bien_kiemsoat: plate,
    so_may: o.engineNumber,
    so_khung: o.chassisNumber,
    loai_xe: o.vehicleType,
    nhan_hieu: VEHICLE_BRAND,
    nam_sanxuat: "",
    ten_chuxe: required(o.fullName, "họ tên"),
    email,
    so_dienthoai: phone,
    dia_chi: required(o.address, "địa chỉ"),
    thamgia_laiphu: true,
    muc_trachnhiem_laiphu: LIABILITY_PER_PERSON,
    so_nguoi_tgia_laiphu: PASSENGERS,
    an_bien_ks: false,
  };
}

export function electricPayload(config: PviConfig, o: PviOrder, now: Date) {
  const period = pviPeriod({ ...o, minutesAhead: ACCIDENT_MINUTES_AHEAD, now });
  const email = config.certificateEmail;
  const fullName = required(o.fullName, "họ tên");
  const address = required(o.address, "địa chỉ");
  const phone = required(o.phone, "SĐT");
  const sumInsured = whole(o.sumInsured, "số tiền bảo hiểm");
  const fee = String(whole(o.fee, "phí"));
  return {
    CpId: config.cpId,
    // MD5(Key + ngay_batdau + thoihan_bh + ma_giaodich + email + sotien_bh + tong_phi)
    Sign: pviSign(config, [period.startDate, period.endDate, o.id, email, String(sumInsured), fee]),
    ma_giaodich: o.id,
    list_nguoithamgia: [
      {
        ten_khach: fullName,
        so_cmnd: "",
        dia_chi: address,
        ngay_sinh: formatDay(required(o.dob, "ngày sinh")),
        dien_thoai: phone,
        nhom_khach: "Chủ hộ",
        loai: 1,
      },
    ],
    khach_hang: fullName,
    cmt_khachhang: "",
    sotien_bh: sumInsured,
    thoihan_bh: period.endDate,
    endtime: period.endTime,
    phi_tyle_phi: ELECTRIC_FEE_RATE,
    tong_phi: fee,
    email,
    ngay_batdau: period.startDate,
    starttime: period.startTime,
    dia_chi: address,
    nnghe_kd: ELECTRIC_TRADE,
    so_dienthoai: phone,
    SoNguoi_HoKhau: whole(o.householdSize, "số thành viên"),
    SoNguoi_Thue: 0,
  };
}

export function studentPayload(config: PviConfig, o: PviOrder, now: Date) {
  if (!o.gender) throw new Error("thiếu giới tính");
  const period = pviPeriod({ ...o, minutesAhead: ACCIDENT_MINUTES_AHEAD, now });
  const fullName = required(o.fullName, "họ tên");
  const buyer = o.parentName || fullName;
  // Đơn học sinh tạo trước 2026-12-23 không lưu địa chỉ.
  const address = o.address || studentAddress(o);
  const sumInsured = whole(o.sumInsured, "số tiền bảo hiểm");
  const fee = whole(o.fee, "phí");
  return {
    CpId: config.cpId,
    Sign: pviHmac(config, [period.startDate, period.endDate, o.id]),
    ma_gdich_doitac: o.id,
    ma_sanpham: STUDENT_PRODUCT,
    ma_dd: o.insuredGroup,
    ngay_batdau: period.startDate,
    thoihan_bh: period.endDate,
    StartTime: period.startTime,
    EndTime: period.endTime,
    khach_hang: buyer,
    dia_chi: address,
    dien_thoai: "",
    Email: config.certificateEmail,
    NguoiMua_BH: buyer,
    // PVI in ô này ở trang 1 của giấy, app cho mọi người có quyền Bảo hiểm xem ảnh trang 1: không điền CCCD.
    CMT_HC_NguoiMua_BH: "",
    ng_gdich_th: "",
    dia_chi_th: "",
    nnghe_kd: "",
    select_nhomkenh: "",
    select_kenhbh: "",
    sotien_bh: sumInsured,
    phi_tyle_phi: 0,
    tong_phi: fee,
    so_nguoi_tg: 1,
    NguoiDinhKem: [
      {
        ho_ten: fullName,
        gioi_tinh: GENDER_LABEL[o.gender],
        ngay_sinh: formatDay(required(o.dob, "ngày sinh")),
        cmt_hc: o.idNumber,
        dia_chi: address,
        dien_thoai: "",
        quan_he: o.parentName ? "Con" : "Ban than",
        ma_ctrinh: STUDENT_PROGRAM,
        QuyenLoi_DinhKem: [{ ma_dkbh: STUDENT_TERM, mtn: sumInsured, phi_bh: fee }],
      },
    ],
  };
}

const REQUESTS = {
  motorbike: ["TaoDon_XeMay", motorbikePayload],
  electric: ["TaoDon_HSDD_CP", electricPayload],
  student: ["TaoDon_TNCN_HSGV", studentPayload],
} as const;

export type PreparedOrder = { send: () => Promise<{ prKey: number | null }> };

// Tách dựng và gửi: lỗi lúc dựng thì chắc chắn PVI chưa có đơn, lỗi lúc gửi thì không chắc.
export function prepareOrder(order: PviOrder, now: Date): PreparedOrder {
  const config = requirePviConfig();
  const [endpoint, build] = REQUESTS[order.product];
  const payload = build(config, order, now);
  return {
    send: async () => {
      const raw = await pviRequest(config, endpoint, payload);
      const prKey = Number(raw.Pr_key ?? raw.pr_key);
      return { prKey: Number.isFinite(prKey) && prKey > 0 ? prKey : null };
    },
  };
}

export type Policy = {
  policyNumber: string;
  policyGcn: string;
  serialNumber: string;
  url: string;
};

// Status 00 chỉ nói lệnh gọi chạy được; chưa có số hoặc file thì PVI chưa cấp xong, trả null.
export async function findPolicy(requestId: string): Promise<Policy | null> {
  const config = requirePviConfig();
  const raw = await pviRequest(config, "GetPolicyNumber", {
    CpId: config.cpId,
    Sign: pviSign(config, [requestId]),
    RequestId: requestId,
  });
  const text = (key: string) => String(raw[key] ?? "").trim();
  if (text("RequestId") && text("RequestId").toLowerCase() !== requestId)
    throw new PviError("malformed", "GetPolicyNumber trả về đơn khác mã đã hỏi");
  const policy = {
    policyNumber: text("PolicyNumber"),
    policyGcn: text("Policy_GCN"),
    serialNumber: text("SerialNumber"),
    url: text("URL"),
  };
  return policy.policyNumber && policy.url ? policy : null;
}
