export interface EmailSender {
  sendOtp(to: string, code: string, expiresInMinutes: number): Promise<void>;
}
