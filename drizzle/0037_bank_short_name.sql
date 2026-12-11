ALTER TABLE "banks" ADD COLUMN "short_name" text;--> statement-breakpoint
UPDATE "banks" SET "short_name" = CASE "code"
  WHEN 'MB' THEN 'MB Bank'
  WHEN 'TPB' THEN 'TPBank'
  WHEN 'BIDV' THEN 'BIDV'
  WHEN 'LPB' THEN 'LPBank'
  WHEN 'MBV' THEN 'MBV'
  WHEN 'MSBA' THEN 'MSB a'
  WHEN 'MSBB' THEN 'MSB b'
  WHEN 'SHB' THEN 'SHB'
  WHEN 'TCB' THEN 'Techcombank'
  WHEN 'VIB' THEN 'VIB'
  WHEN 'VPA' THEN 'VPBank'
  WHEN 'VPB' THEN 'VPBank NEO'
  WHEN 'SHOPEEPAY' THEN 'ShopeePay'
  ELSE "name"
END;--> statement-breakpoint
ALTER TABLE "banks" ALTER COLUMN "short_name" SET NOT NULL;
