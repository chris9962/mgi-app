"use client";

import { OrderDialog } from "@/components/insurance/OrderDialog";
import { DEFAULT_VEHICLE_TYPE, defaultStartDate } from "@/lib/insurance";
import { studentApi } from "@/lib/studentApi";
import type { StudentState, StudentVoucher } from "@/lib/studentState";
import { InsuranceContact } from "./InsuranceContact";

const suggestAddress = async (q: string) => {
  const r = await studentApi<string[]>("GET", `/api/addresses?q=${encodeURIComponent(q)}`);
  return r.ok ? r.data : [];
};

// Cùng hộp với Tặng bảo hiểm của nhân viên; bỏ Loại xe, thêm ô Mã voucher nhận qua Zalo.
export function ClaimInsuranceDialog({
  state,
  voucher,
  onClose,
  onCreated,
}: {
  state: StudentState;
  voucher: StudentVoucher;
  onClose: () => void;
  onCreated: () => Promise<void>;
}) {
  return (
    <OrderDialog
      title="Nhận bảo hiểm"
      submitLabel="Nhận bảo hiểm"
      forStudent
      classHidden
      voucherNote={<InsuranceContact state={state} voucher={voucher} className="text-[13.5px]" />}
      suggestAddress={suggestAddress}
      initial={{
        product: "motorbike",
        startDate: defaultStartDate(),
        fullName: state.customer.fullName,
        className: state.customer.className,
        schoolName: state.school.name,
        phone: state.phone,
        address: "",
        dob: state.dob ?? "",
        gender: "",
        idNumber: "",
        parentName: "",
        licensePlate: "",
        vehicleType: DEFAULT_VEHICLE_TYPE,
        chassisNumber: "",
        engineNumber: "",
        householdSize: "",
      }}
      onSubmit={async (body) => {
        const r = await studentApi("POST", "/api/customers/me/insurance", body);
        if (r.ok) await onCreated();
        return r;
      }}
      onClose={onClose}
    />
  );
}
