import React from "react";
import { useNavigate } from "react-router-dom";
import Footer from "./Footer";
import {
  Users,
  ShieldCheck,
  CalendarDays,
  CheckSquare,
  Lock,
} from "lucide-react";

const FEATURES = [
  {
    icon: Users,
    title: "Group Chat",
    description: "Coordinate events in real time with group chat and shared attachments.",
    color: "blue",
  },
  {
    icon: ShieldCheck,
    title: "Role-Based Access",
    description: "Manage organizer permissions and limit chat history and downloads to group members.",
    color: "emerald",
  },
  {
    icon: CalendarDays,
    title: "Event Registration",
    description: "Browse community events, register, and check attendance from the dashboard.",
    color: "pink",
  },
  {
    icon: CheckSquare,
    title: "Event Prep",
    description: "Generate a run of show and save planning notes alongside your event.",
    color: "violet",
  },
];

const colorMap = {
  blue: {
    text: "text-blue-400",
    bg: "bg-blue-500/10",
    border: "border-blue-500/20",
    hoverBorder: "group-hover:border-blue-400/40",
    glow: "shadow-[0_0_20px_rgba(59,130,246,0.3)]",
  },
  emerald: {
    text: "text-emerald-400",
    bg: "bg-emerald-500/10",
    border: "border-emerald-500/20",
    hoverBorder: "group-hover:border-emerald-400/40",
    glow: "shadow-[0_0_20px_rgba(16,185,129,0.3)]",
  },
  pink: {
    text: "text-pink-400",
    bg: "bg-pink-500/10",
    border: "border-pink-500/20",
    hoverBorder: "group-hover:border-pink-400/40",
    glow: "shadow-[0_0_20px_rgba(236,72,153,0.3)]",
  },
  violet: {
    text: "text-violet-400",
    bg: "bg-violet-500/10",
    border: "border-violet-500/20",
    hoverBorder: "group-hover:border-violet-400/40",
    glow: "shadow-[0_0_20px_rgba(139,92,246,0.3)]",
  },
};

function Landing() {
  const navigate = useNavigate();

  return (
    <div className="bg-[#030712] min-h-screen w-full overflow-hidden text-slate-100 relative font-sans flex flex-col justify-between">
      
      {/* Breathtaking background space aurora spheres */}
      <div className="absolute top-[-10%] left-1/2 -translate-x-1/2 w-[70vw] h-[60vh] rounded-full bg-indigo-600/10 blur-[130px] pointer-events-none z-0" />
      <div className="absolute top-[25%] left-[20%] w-[35vw] h-[35vh] rounded-full bg-pink-600/5 blur-[120px] pointer-events-none z-0" />
      <div className="absolute bottom-[10%] right-[10%] w-[45vw] h-[45vh] rounded-full bg-violet-600/5 blur-[140px] pointer-events-none z-0" />

      {/* Glassmorphic Navbar */}
      <nav className="relative z-50 flex items-center justify-between px-6 md:px-10 py-6 border-b border-white/5 bg-slate-950/40 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white shadow-glow">
            <Lock className="h-5 w-5" strokeWidth={2.2} />
          </div>
          <span className="text-2xl md:text-3xl font-extrabold tracking-tight text-white font-display">
            Meet<span className="bg-gradient-to-r from-violet-400 to-pink-400 bg-clip-text text-transparent">Sphere</span>
          </span>
        </div>


        <div className="flex items-center gap-3 md:gap-5">
          <button
            type="button"
            className="text-slate-300 font-medium hover:text-white transition duration-200"
            onClick={() => navigate("/login")}
          >
            Log in
          </button>

          <button
            type="button"
            className="bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white px-4 md:px-6 py-2.5 md:py-3 rounded-xl font-semibold transition duration-300 shadow-lg shadow-indigo-950/30 hover:scale-[1.02] active:scale-100"
            onClick={() => navigate("/login")}
          >
            Get Started
          </button>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 md:px-10 lg:px-20 pt-16 pb-28 max-w-7xl mx-auto text-center w-full">
        
        {/* Glowing Badge Pill */}
        <div className="inline-flex items-center gap-2 bg-indigo-500/10 border border-indigo-500/25 px-4.5 py-1.5 rounded-full mb-8 shadow-[0_0_20px_rgba(99,102,241,0.15)] animate-pulse-soft">
          <span className="text-indigo-400 font-semibold text-xs tracking-wider uppercase">✨ platform</span>
          <p className="text-slate-300 text-xs font-medium">
            All-in-one Collaboration Platform
          </p>
        </div>

        {/* Breathtaking Typography */}
        <h1 className="text-4xl sm:text-6xl md:text-7xl lg:text-8xl font-black leading-[1.1] tracking-tight text-white font-display max-w-4xl">
          Plan and run<br />
          <span className="bg-gradient-to-r from-blue-400 via-indigo-400 to-pink-500 bg-clip-text text-transparent">community events.</span>
        </h1>

        {/* Captivating Subtitle */}
        <p className="text-slate-400 text-lg md:text-xl mt-6 leading-relaxed max-w-2xl">
          Publish events, manage registrations, and coordinate with your team in one workspace.
        </p>

        {/* Centered CTA Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 md:gap-5 mt-10 w-full sm:w-auto">
          <button
            type="button"
            className="w-full sm:w-auto bg-gradient-to-r from-blue-500 via-indigo-500 to-purple-600 hover:from-blue-400 hover:to-purple-500 text-white px-8 py-4 rounded-2xl font-bold text-lg transition duration-300 shadow-[0_0_30px_rgba(99,102,241,0.4)] hover:scale-[1.03] active:scale-100"
            onClick={() => navigate("/login")}
          >
            Get Started For Free
          </button>

          <button
            type="button"
            className="w-full sm:w-auto border border-white/10 hover:border-white/20 bg-slate-900/60 hover:bg-slate-900/80 px-8 py-4 rounded-2xl font-bold text-lg flex items-center justify-center gap-3 transition duration-300 text-slate-300 hover:text-white backdrop-blur-sm"
            onClick={() => navigate("/dashboard")}
          >
            Explore events
          </button>
        </div>

        {/* Centered Features Cards Row */}
        <div
          id="features"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 w-full max-w-5xl mt-24 z-20"
        >
          {FEATURES.map(({ icon: Icon, title, description, color }) => {
            const styles = colorMap[color];
            return (
              <div 
                key={title} 
                className={`flex flex-col items-center text-center p-6 rounded-2xl border border-white/5 bg-slate-950/40 backdrop-blur-md group hover:border-white/10 ${styles.hoverBorder} transition-all duration-500 hover:-translate-y-1 shadow-glass hover:${styles.glow}`}
              >
                <div className={`w-14 h-14 rounded-2xl bg-[#0b0f19] border ${styles.border} flex items-center justify-center ${styles.text} group-hover:scale-110 transition-transform duration-300 shadow-[inset_0_1px_1px_rgba(255,255,255,0.08)] relative overflow-hidden`}>
                  <div className={`absolute inset-0 ${styles.bg} opacity-0 group-hover:opacity-100 transition-opacity duration-300 blur-sm`} />
                  <Icon size={24} className="relative z-10" /> 
                </div>
                <h3 className="font-bold text-lg text-white mt-5 tracking-wide font-display">{title}</h3>
                <p className="text-slate-400 text-sm mt-2 leading-relaxed">{description}</p>
              </div>
            );
          })}
        </div>

      </section>

      <Footer />

      {/* Scrollable Perspective Wireframe Grid */}
      <div className="perspective-container">
        <div className="perspective-grid" />
      </div>

      <style dangerouslySetInnerHTML={{ __html: `
        .perspective-container {
          perspective: 450px;
          perspective-origin: 50% 25%;
          position: absolute;
          bottom: 0;
          left: 0;
          right: 0;
          height: 450px;
          overflow: hidden;
          pointer-events: none;
          z-index: 1;
        }
        .perspective-grid {
          width: 200%;
          height: 250%;
          margin-left: -50%;
          background-image: 
            linear-gradient(to right, rgba(99, 102, 241, 0.12) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(99, 102, 241, 0.12) 1px, transparent 1px);
          background-size: 50px 50px;
          transform: rotateX(65deg);
          transform-origin: 50% 0%;
          animation: gridScroll 16s linear infinite;
          mask-image: linear-gradient(to top, rgba(0, 0, 0, 0.85) 0%, rgba(0, 0, 0, 0) 75%);
          -webkit-mask-image: linear-gradient(to top, rgba(0, 0, 0, 0.85) 0%, rgba(0, 0, 0, 0) 75%);
        }
        @keyframes gridScroll {
          0% {
            background-position: 0 0;
          }
          100% {
            background-position: 0 50px;
          }
        }
      `}} />

    </div>
  );
}

export default Landing;
