"use client";

import { ShieldPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { apiSend } from "@/lib/api";
import { DEFAULT_VEHICLE_TYPE, defaultStartDate } from "@/lib/insurance";
import type { IdNumberView } from "@/lib/permissions";
import { OrderDialog } from "./OrderDialog";

export type GiftStudent = {
  fullName: string;
  className: string;
  schoolName: string;
  phone: string;
  address: string;
  dob: string | null;
} & IdNumberView;

export function GiftInsuranceButton({
  voucherId,
  student,
}: {
  voucherId: string;
  student: GiftStudent;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)} aria-label={`Tặng bảo hiểm cho ${student.fullName}`}>
        <ShieldPlus size={16} aria-hidden />
        Tặng bảo hiểm
      </Button>
      {open && (
        <OrderDialog
          title="Tặng bảo hiểm"
          submitLabel="Tạo đơn"
          idNumberHidden={student.idNumberHidden}
          initial={{
            product: "motorbike",
            startDate: defaultStartDate(),
            fullName: student.fullName,
            className: student.className,
            schoolName: student.schoolName,
            phone: student.phone,
            address: student.address,
            dob: student.dob ?? "",
            gender: "",
            idNumber: student.idNumber,
            parentName: "",
            licensePlate: "",
            vehicleType: DEFAULT_VEHICLE_TYPE,
            chassisNumber: "",
            engineNumber: "",
            householdSize: "",
          }}
          onSubmit={async (body) => {
            const r = await apiSend("POST", `/api/admin/vouchers/${voucherId}/insurance`, body);
            if (r.ok) {
              setOpen(false);
              router.refresh();
            }
            return r;
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
