import os
import smtplib
from email.mime.text import MIMEText
from email.header import Header
from dotenv import load_dotenv
import logging

load_dotenv()

logger = logging.getLogger("email_service")


def send_verification_email(email: str, token: str):
    frontend_url = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
    verification_link = f"{frontend_url}/verify-email?token={token}"

    host = os.getenv("SMTP_HOST")
    port = int(os.getenv("SMTP_PORT", 587))
    user = os.getenv("SMTP_USERNAME")
    password = os.getenv("SMTP_PASSWORD")
    sender = os.getenv("SMTP_FROM", "noreply@helpdesk.com")

    subject = "Lütfen E-posta Adresinizi Doğrulayın"
    html_content = f"""
    <html>
      <body style="font-family: Arial, sans-serif; background-color: #f9fafb; margin: 0; padding: 40px; color: #111827;">
        <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 32px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05);">
          <div style="text-align: center; margin-bottom: 24px;">
            <span style="font-size: 24px; font-weight: bold; color: #5B6AF0;">University Helpdesk</span>
          </div>
          <h2 style="font-size: 20px; font-weight: 700; margin-bottom: 16px;">E-posta Doğrulaması</h2>
          <p style="font-size: 14px; line-height: 1.5; color: #4B5563; margin-bottom: 24px;">
            University Helpdesk paneline kaydolduğunuz için teşekkür ederiz. Hesabınızı etkinleştirmek ve güvenliğinizi sağlamak için lütfen aşağıdaki bağlantıya tıklayarak e-posta adresinizi doğrulayın.
          </p>
          <div style="text-align: center; margin-bottom: 24px;">
            <a href="{verification_link}" style="background-color: #5B6AF0; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; font-size: 14px; display: inline-block;">E-postayı Doğrula</a>
          </div>
          <p style="font-size: 12px; color: #9CA3AF; margin-bottom: 8px;">
            Eğer buton çalışmıyorsa aşağıdaki bağlantıyı tarayıcınıza kopyalayabilirsiniz:
          </p>
          <p style="font-size: 12px; word-break: break-all; color: #5B6AF0; background-color: #f3f4f6; padding: 10px; border-radius: 6px;">
            {verification_link}
          </p>
          <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 24px 0;" />
          <p style="font-size: 11px; text-align: center; color: #9CA3AF; margin: 0;">
            Bu e-posta otomatik olarak gönderilmiştir, lütfen yanıtlamayınız.
          </p>
        </div>
      </body>
    </html>
    """

    try:
        msg = MIMEText(html_content, "html", "utf-8")
        msg["Subject"] = Header(subject, "utf-8")
        msg["From"] = sender
        msg["To"] = email

        server = smtplib.SMTP(host, port)
        server.starttls()
        server.login(user, password)
        server.sendmail(sender, [email], msg.as_string())
        server.quit()

        logger.info(f"Verification email sent to {email} successfully.")
        print(f"[EMAIL] Verification email sent to {email}")
    except Exception as e:
        print(f"SMTP Error: {e}")
        raise
