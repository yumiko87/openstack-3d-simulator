import { useState } from 'react';
import { ChevronDown, ChevronUp, Info } from 'lucide-react';
import { PLANE_META, ZONE_COLORS } from '../domain/types';

export function LegendOverlay() {
  const [open, setOpen] = useState(false);

  const zones = [
    { label: 'Client / VIP', color: '#22d3ee' },
    { label: 'Cluster (HAProxy/DB/MQ)', color: ZONE_COLORS.cluster },
    { label: 'Control (Keystone/Nova/Cinder)', color: ZONE_COLORS.control },
    { label: 'Network (OVS/VLAN)', color: ZONE_COLORS.network },
    { label: 'Compute Ceph Zone', color: ZONE_COLORS['compute-ceph'] },
    { label: 'Compute SAN Zone', color: ZONE_COLORS['compute-san'] },
    { label: 'Cinder Ceph & Backup', color: ZONE_COLORS['cinder-backup'] },
    { label: 'External Ceph MON/OSD', color: ZONE_COLORS['ceph-mon'] },
    { label: 'Brocade Directors / Hitachi SAN', color: ZONE_COLORS['san-director'] },
  ];

  return (
    <div className="absolute bottom-3 left-3 z-20 max-w-xs">
      <div className="glass-panel rounded-xl overflow-hidden shadow-2xl">
        <button
          onClick={() => setOpen(!open)}
          className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-200 hover:bg-slate-800/60 transition-colors"
        >
          <span className="flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-cyan-400" />
            Chú thích màu & ký hiệu
          </span>
          {open ? <ChevronDown className="w-3.5 h-3.5 text-slate-400" /> : <ChevronUp className="w-3.5 h-3.5 text-slate-400" />}
        </button>

        {open && (
          <div className="px-3 pb-3 pt-1.5 border-t border-slate-800/80 space-y-2.5 text-[10.5px]">
            <div className="space-y-1">
              <div className="text-[9.5px] uppercase tracking-wider text-slate-500 font-semibold">
                Tầng kiến trúc (Bong bóng)
              </div>
              <div className="grid grid-cols-1 gap-1">
                {zones.map((z) => (
                  <div key={z.label} className="flex items-center gap-2 text-slate-300">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: z.color, boxShadow: `0 0 6px ${z.color}88` }}
                    />
                    <span>{z.label}</span>
                  </div>
                ))}
                <div className="flex items-center gap-2 text-amber-200 pt-0.5">
                  <span className="w-3.5 h-3.5 rounded-full border-2 border-amber-400 flex items-center justify-center shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  </span>
                  <span>Vòng đôi = Node lai (114.40 / 113.229 / 12× SAN Hosts)</span>
                </div>
              </div>
            </div>

            <div className="space-y-1 border-t border-slate-800/80 pt-2">
              <div className="text-[9.5px] uppercase tracking-wider text-slate-500 font-semibold">
                Giao thức / Mặt phẳng mạng
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                {Object.entries(PLANE_META).map(([key, meta]) => (
                  <div key={key} className="flex items-center gap-1.5 text-slate-300">
                    <span
                      className="w-3 h-0.5 rounded-full shrink-0"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span className="truncate">{meta.shortLabel}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
