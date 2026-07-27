import { useNavigate } from 'react-router-dom';

export default function SocialPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-full px-6 pt-7">
      <div className="text-gold-gradient text-2xl font-black">اجتماعی</div>

      <div className="mt-5 flex flex-col gap-3.5">
        <SocialMenuCard
          icon="👥"
          title="دوستان"
          subtitle="لیست دوستان، درخواست‌ها و دعوت به بازی"
          accentColor="#D4A94C"
          onClick={() => navigate('/friends')}
        />
        <SocialMenuCard
          icon="🎖️"
          title="کلن"
          subtitle="عضویت، جنگ کلن و رتبه‌بندی هفتگی"
          accentColor="#CD7F32"
          onClick={() => navigate('/clan')}
        />
        <SocialMenuCard
          icon="💬"
          title="پیام‌ها"
          subtitle="گفتگوی خصوصی با دوستانت"
          accentColor="#C0435A"
          onClick={() => navigate('/messages')}
        />
      </div>
    </div>
  );
}

function SocialMenuCard({ icon, title, subtitle, accentColor, onClick }) {
  return (
    <button
      onClick={onClick}
      className="gold-frame flex items-center gap-4 rounded-[18px] px-5 py-4.5 text-right transition hover:border-gold-500/30 hover:bg-white/[0.04]"
    >
      <div
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-xl"
        style={{ backgroundColor: `${accentColor}2E` }}
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="font-semibold text-light-100">{title}</div>
        <div className="text-sm text-light-300">{subtitle}</div>
      </div>
      <span className="text-gold-500/40">‹</span>
    </button>
  );
}