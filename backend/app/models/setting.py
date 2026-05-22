"""
models/setting.py

Sistem genelinde anahtar-değer çiftleri olarak saklanan yapılandırma parametreleri.
Kullanıcı arayüzü üzerinden dinamik olarak güncellenebilir; böylece yeniden başlatma gerekmez.
"""

from sqlalchemy import Column, String
from app.core.database import Base


class SystemSetting(Base):
    __tablename__ = "system_settings"

    # Birincil anahtar olarak ayar adı (örn. "rule_a_idle_hours")
    key = Column(String, primary_key=True, index=True, nullable=False)

    # Tüm değerler dize olarak saklanır; okuma sırasında (float, int vb.) dönüştürülür.
    value = Column(String, nullable=False)

    def __repr__(self) -> str:
        return f"<SystemSetting key={self.key!r} value={self.value!r}>"
