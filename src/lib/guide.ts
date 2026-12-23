// CKEditor trả các đoạn trống thành <p>&nbsp;</p>: lưu nguyên thì bước học sinh xem có một dòng trắng.
export const isBlankGuide = (html: string) => !html.replace(/<[^>]*>|&nbsp;|\s/g, "");
