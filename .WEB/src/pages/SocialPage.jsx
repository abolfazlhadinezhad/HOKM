import { useNavigate } from 'react-router-dom';

export default function SocialPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-full bg-gradient-to-b from-dark-900 to-dark-800 px-6 pt-7">
      <div className="text-2xl font-bold text-light-100">اجتماعی</div>

      <div className="mt-5 flex flex-col gap-3.5">
        <SocialMenuCard
          icon="👥"
          title="دوستان"
          subtitle="لیست دوستان، درخواست‌ها و دعوت به بازی"
          accentColor="#3B82F6"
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
          accentColor="#1D4ED8"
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
      className="flex items-center gap-4 rounded-[18px] bg-white/5 px-5 py-4.5 text-right hover:bg-white/[0.07]"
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
    </button>
  );
}
