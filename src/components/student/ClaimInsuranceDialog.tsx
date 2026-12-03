"use client";

import { OrderDialog } from "@/components/insurance/OrderDialog";
import { DEFAULT_VEHICLE_TYPE, defaultStartDate } from "@/lib/insurance";
import { studentApi } from "@/lib/studentApi";
import type { StudentState } from "@/lib/studentState";

const suggestAddress = async (q: string) => {
  const r = await studentApi<string[]>("GET", `/api/addresses?q=${encodeURIComponent(q)}`);
  return r.ok ? r.data : [];
};

// Cùng hộp với Tặng bảo hiểm của nhân viên; bỏ Loại xe, Số khung, Số máy, thêm ô Mã voucher nhận qua Zalo.
export function ClaimInsuranceDialog({
  state,
  onClose,
  onCreated,
}: {
  state: StudentState;
  onClose: () => void;
  onCreated: () => Promise<void>;
}) {
  return (
    <OrderDialog
      title="Lấy bảo hiểm"
      submitLabel="Lấy bảo hiểm"
      schoolName={state.school.name}
      forStudent
      suggestAddress={suggestAddress}
      initial={{
        product: "motorbike",
        startDate: defaultStartDate(),
        fullName: state.customer.fullName,
        className: state.customer.className,
        parentPhone: state.voucher?.zalo.phone ?? "",
        address: "",
        dob: "",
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
