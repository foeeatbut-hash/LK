import React from 'react';
import {
  ArrowRight,
  Calculator,
  Columns2,
  FilePenLine,
  FolderKanban,
  Layers,
  MessageSquare,
  SlidersHorizontal,
} from 'lucide-react';
import { ASSETS } from '../data/seedData';
import type { CabinetIntent } from './VezaCabinetEmbed';

interface VezaPublicPortalProps {
  draftCount: number;
  unreadMessages: number;
  onEnterAccount: (intent?: CabinetIntent) => void;
}

export const VezaPublicPortal: React.FC<VezaPublicPortalProps> = ({
  draftCount,
  unreadMessages,
  onEnterAccount,
}) => {
  return (
    <div className="min-h-screen bg-[#F5F8F6] text-[#102119] flex flex-col">
      {/* Top Bar: strict 3-zone contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200/90">
        <div className="max-w-[1360px] mx-auto px-6 lg:px-10 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#top"
            className="text-xl font-extrabold tracking-tight text-[#0C2419] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#007A3D]"
          >
            ВЕЗА
          </a>

          {/* Zone 2: 4 concise single-line nav links */}
          <nav
            aria-label="Основная навигация"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
          >
            <a
              href="#equipment"
              className="hover:text-[#007A3D] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:border-[#007A3D]"
            >
              Продукция
            </a>
            <a
              href="#workflow"
              className="hover:text-[#007A3D] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:border-[#007A3D]"
            >
              Подбор и расчёты
            </a>
            <a
              href="#bim"
              className="hover:text-[#007A3D] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:border-[#007A3D]"
            >
              BIM и документация
            </a>
            <a
              href="#contacts"
              className="hover:text-[#007A3D] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:border-[#007A3D]"
            >
              Инжиниринг
            </a>
          </nav>

          {/* Zone 3: 1 primary CTA — Личный кабинет справа сверху */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onEnterAccount({ left: 'summary', preserveIfLoaded: true })}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#007A3D] hover:bg-[#006331] active:bg-[#005128] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007A3D]"
            >
              <span>Личный кабинет</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="bg-white border-b border-slate-200/80">
          <div className="max-w-[1360px] mx-auto px-6 lg:px-10 py-12 lg:py-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
              {/* Left Copy Column */}
              <div className="lg:col-span-6 flex flex-col justify-between py-2">
                <div>
                  <p className="text-sm font-medium text-[#007A3D] mb-3">
                    Российское производство вентиляционного и климатического оборудования
                  </p>
                  <h1 className="text-3xl sm:text-4xl lg:text-[44px] font-extrabold tracking-tight text-[#0C2419] leading-[1.12] mb-5">
                    Инженерная экосистема ВЕЗА для расчётов и подбора систем ОВиК
                  </h1>
                  <p className="text-base text-slate-600 leading-relaxed max-w-xl mb-8">
                    Выполняйте аэродинамические и теплотехнические расчёты, формируйте заявки на
                    подбор даже по неполным исходным данным и открывайте два раздела кабинета
                    одновременно на одном экране.
                  </p>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onEnterAccount({ left: 'summary' })}
                      className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-semibold text-white bg-[#007A3D] hover:bg-[#006331] rounded-lg transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007A3D]"
                    >
                      <span>Открыть кабинет ОВиК</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onEnterAccount({ left: 'sel' })}
                      className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#0C2419] bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007A3D]"
                    >
                      <span>Веб-подбор оборудования</span>
                    </button>
                  </div>
                </div>

                {/* Quiet inline account summary strip — unboxed metadata */}
                <div className="mt-10 pt-6 border-t border-slate-200 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500">
                  <span>
                    Активный профиль: <strong className="font-semibold text-slate-700">Анна Котова · ПИ «Югпроект»</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Черновиков заявок: <strong className="font-semibold text-slate-700 tabular-nums">{draftCount}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Новых сообщений от инженера ВЕЗА:{' '}
                    <strong className="font-semibold text-slate-700 tabular-nums">{unreadMessages}</strong>
                  </span>
                </div>
              </div>

              {/* Right Hero Media Column */}
              <div className="lg:col-span-6">
                <div className="relative h-72 sm:h-96 lg:h-full min-h-[340px] rounded-xl overflow-hidden bg-slate-900 border border-slate-200">
                  <img
                    src={ASSETS.heroAhu}
                    alt="Модульная центральная приточно-вытяжная установка ВЕЗА ВЕРОСА в современной вентиляционной камере"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0C2419]/80 via-[#0C2419]/20 to-transparent" />
                  <div className="absolute bottom-0 left-0 right-0 p-6 text-white">
                    <p className="text-xs font-medium text-emerald-200 mb-1">
                      Серия ВЕРОСА · Центральные кондиционеры
                    </p>
                    <p className="text-base font-semibold leading-snug">
                      От 1 200 до 120 000 м³/ч · Полная совместимость с BIM (Revit, NanoCAD)
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Full-width 4-column quantitative engineering metrics strip */}
            <div className="mt-10 pt-8 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-6">
              <div>
                <p className="text-2xl font-bold text-[#0C2419] tabular-nums">8 заводов</p>
                <p className="text-xs text-slate-500 mt-1">Производственные площадки в РФ и СНГ</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-[#0C2419] tabular-nums">120 000 м³/ч</p>
                <p className="text-xs text-slate-500 mt-1">Максимальный расход линейки ВЕРОСА</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-[#0C2419] tabular-nums">15 минут</p>
                <p className="text-xs text-slate-500 mt-1">Предварительная оценка габаритов по расходу</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-[#0C2419] tabular-nums">ISO 9001</p>
                <p className="text-xs text-slate-500 mt-1">Аэродинамическая лаборатория и сертификация</p>
              </div>
            </div>
          </div>
        </section>

        {/* Equipment Catalog with direct jump to Personal Account selection */}
        <section id="equipment" className="max-w-[1360px] mx-auto px-6 lg:px-10 py-14">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0C2419]">
                Основные линейки оборудования ВЕЗА
              </h2>
              <p className="text-sm text-slate-600 mt-2 max-w-2xl">
                Выберите категорию, чтобы перейти в программу подбора личного кабинета — параметры
                можно ввести частично, начиная только с расхода воздуха.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onEnterAccount({
                  left: 'catalog',
                  catG: 'duct',
                  right: 'rqv',
                  rq: 'З-1051',
                })
              }
              className="text-sm font-semibold text-[#007A3D] hover:text-[#00582C] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer self-start md:self-auto"
            >
              <span>Весь каталог в подборе</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Asymmetric 12-col industrial grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Marquee Card 1: ВЕРОСА */}
            <article className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
              <div className="h-56 bg-slate-100 overflow-hidden">
                <img
                  src={ASSETS.verosaUnit}
                  alt="Центральный кондиционер ВЕРОСА"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-6 flex-1 flex flex-col justify-between">
                <div>
                  <p className="text-xs text-slate-500 mb-1.5">
                    ВЕРОСА-200 / 300 / 500 · Общепром, У1, Медицинское
                  </p>
                  <h3 className="text-xl font-bold text-[#0C2419] mb-2">
                    Центральные кондиционеры и приточные установки
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed mb-5">
                    Модульные каркасно-панельные агрегаты с рекуперацией, водяным или электрическим
                    нагревом и встроенной автоматикой.
                  </p>
                </div>
                <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                  <span className="text-xs font-mono-tech text-slate-600">
                    1 200 – 28 000 м³/ч · 150 – 1 100 Па
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onEnterAccount({
                        left: 'c-ahu',
                        selv: 'БАЗИС',
                        right: 'catalog',
                        catG: 'ahu',
                      })
                    }
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#007A3D] hover:text-[#00582C] whitespace-nowrap cursor-pointer"
                  >
                    <span>Подобрать ВЕРОСА</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </article>

            {/* Marquee Card 2: Вентиляторы */}
            <article className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
              <div className="h-56 bg-slate-100 overflow-hidden">
                <img
                  src={ASSETS.vranFan}
                  alt="Радиальный вентилятор ВЕЗА ВРАН"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-6 flex-1 flex flex-col justify-between">
                <div>
                  <p className="text-xs text-slate-500 mb-1.5">
                    ВРАН · ВРАВ · КРОС · Противодымная вентиляция (ДУ)
                  </p>
                  <h3 className="text-xl font-bold text-[#0C2419] mb-2">
                    Промышленные и крышные вентиляторы
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed mb-5">
                    Радиальные, осевые и крышные вентиляторы для общеобменных систем, дымоудаления
                    400/600 °C и подпора воздуха в лестничные клетки.
                  </p>
                </div>
                <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                  <span className="text-xs font-mono-tech text-slate-600">
                    1 800 – 26 000 м³/ч · 160 – 1 650 Па
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onEnterAccount({
                        left: 's-fan',
                        selv: 'канальные',
                        right: 'catalog',
                        catG: 'duct',
                      })
                    }
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#007A3D] hover:text-[#00582C] whitespace-nowrap cursor-pointer"
                  >
                    <span>Подобрать вентиляторы</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </article>

            {/* Compact secondary row: Клапаны & Завесы */}
            <article className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500 mb-1">КПУ-1Н · КПД · КЛАД</p>
                <h3 className="text-lg font-bold text-[#0C2419]">
                  Противопожарные и воздушные клапаны
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  Огнестойкость EI 60 / EI 90 / EI 120, приводы 24 и 220 В, взрывозащищённое исполнение.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onEnterAccount({
                    left: 's-valve',
                    right: 'catalog',
                    catG: 'valve',
                  })
                }
                className="px-4 py-2 text-sm font-semibold text-[#007A3D] bg-[#007A3D]/8 hover:bg-[#007A3D]/15 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Перейти к подбору
              </button>
            </article>

            <article className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500 mb-1">AeroBlast · АВО · Калориферы</p>
                <h3 className="text-lg font-bold text-[#0C2419]">
                  Воздушно-тепловые завесы и отопление
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  Водяные и электрические завесы для ворот, промышленные воздухонагреватели.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onEnterAccount({
                    left: 's-cur',
                    right: 'catalog',
                    catG: 'cur',
                  })
                }
                className="px-4 py-2 text-sm font-semibold text-[#007A3D] bg-[#007A3D]/8 hover:bg-[#007A3D]/15 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Перейти к подбору
              </button>
            </article>
          </div>
        </section>

        {/* How the New Personal Account Works */}
        <section id="workflow" className="bg-white border-y border-slate-200/80">
          <div className="max-w-[1360px] mx-auto px-6 lg:px-10 py-14">
            <div className="max-w-2xl mb-10">
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0C2419]">
                Новый формат работы в Личном кабинете ОВиК
              </h2>
              <p className="text-sm text-slate-600 mt-2">
                Спроектирован под реальный цикл проектировщика: когда часть данных ещё не посчитана,
                а габариты и бюджет нужно согласовать уже сегодня.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-lg bg-[#007A3D]/10 text-[#007A3D] flex items-center justify-center">
                  <FilePenLine className="w-5 h-5" aria-hidden="true" />
                </div>
                <h3 className="text-base font-bold text-[#0C2419]">
                  01. Черновики и подбор по неполным данным
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Отправляйте оборудование на предварительную оценку, указав только расход воздуха
                  без напора ΔP. Сохраняйте черновик и дополняйте параметры после увязки сети.
                </p>
              </div>

              <div className="space-y-3">
                <div className="w-10 h-10 rounded-lg bg-[#007A3D]/10 text-[#007A3D] flex items-center justify-center">
                  <Columns2 className="w-5 h-5" aria-hidden="true" />
                </div>
                <h3 className="text-base font-bold text-[#0C2419]">
                  02. Два раздела на одном экране
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Открывайте расчёт воздуховода слева и черновик заявки справа, либо программу подбора
                  рядом с перепиской с инженером ВЕЗА — без переключения вкладок.
                </p>
              </div>

              <div className="space-y-3">
                <div className="w-10 h-10 rounded-lg bg-[#007A3D]/10 text-[#007A3D] flex items-center justify-center">
                  <Layers className="w-5 h-5" aria-hidden="true" />
                </div>
                <h3 className="text-base font-bold text-[#0C2419]">
                  03. Сквозная привязка к проектам
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Все расчёты, черновики заявок, готовые ТКП и переписка по системам П1/В1/ДУ1
                  хранятся в единой карточке объекта.
                </p>
              </div>
            </div>

            {/* Direct entry shortcuts to Personal Account modules */}
            <div id="bim" className="mt-10 pt-8 border-t border-slate-200">
              <p className="text-xs font-semibold text-slate-500 mb-4">
                Быстрый вход в рабочие связки Личного кабинета
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <button
                  type="button"
                  onClick={() =>
                    onEnterAccount({ left: 'c-duct', right: 'rqv', rq: 'З-1051', split: 55 })
                  }
                  className="p-4 text-left bg-[#F5F8F6] hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#0C2419]">
                    <Calculator className="w-4 h-4 text-[#007A3D]" aria-hidden="true" />
                    <span>Расчёты + Черновик</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Перенос расхода и напора в заявку в 1 клик
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onEnterAccount({ left: 'sel', right: 'chat', chObj: 'sp2', ch: 'ovik', split: 55 })
                  }
                  className="p-4 text-left bg-[#F5F8F6] hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#0C2419]">
                    <SlidersHorizontal className="w-4 h-4 text-[#007A3D]" aria-hidden="true" />
                    <span>Подбор + Чат ВЕЗА</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Уточнение габаритов и BIM с инженером
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onEnterAccount({ left: 'objects', obj: 'sp2', tab: 'systems', right: 'rq', split: 55 })
                  }
                  className="p-4 text-left bg-[#F5F8F6] hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#0C2419]">
                    <FolderKanban className="w-4 h-4 text-[#007A3D]" aria-hidden="true" />
                    <span>Проекты + Заявки</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Контроль статусов по объектам стадии П и РД
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onEnterAccount({ left: 'rqv', rq: 'З-1051', right: 'chat', chObj: 'sp2', ch: 'ovik', split: 55 })
                  }
                  className="p-4 text-left bg-[#F5F8F6] hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#0C2419]">
                    <MessageSquare className="w-4 h-4 text-[#007A3D]" aria-hidden="true" />
                    <span>Заявки + Переписка</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Дополнение черновиков по ответам куратора
                  </p>
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Corporate Footer */}
      <footer id="contacts" className="bg-[#0B281B] text-slate-300">
        <div className="max-w-[1360px] mx-auto px-6 lg:px-10 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <p className="text-lg font-extrabold text-white tracking-tight">ВЕЗА</p>
            <p className="text-xs text-slate-400 mt-1">
              Инженерный портал подбора климатического и вентиляционного оборудования
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-400">
            <span>Техническая поддержка ОВиК: +7 (495) 980-07-48</span>
            <span aria-hidden="true">·</span>
            <span>veza.ru</span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => onEnterAccount({ left: 'summary', preserveIfLoaded: true })}
              className="text-emerald-300 hover:text-white font-medium cursor-pointer"
            >
              Перейти в личный кабинет
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
