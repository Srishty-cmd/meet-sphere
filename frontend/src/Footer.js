import { Link } from 'react-router-dom';

function Footer() {
  return (
    <footer className="full-width-footer relative z-30 mt-auto bg-[#020617] border-t border-slate-800">
      <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row justify-between gap-4">
        <p className="text-slate-400"><span className="font-semibold text-white">MeetSphere</span> · Community event workspace</p>
        <nav aria-label="Footer" className="flex flex-wrap gap-5 text-sm text-slate-300">
          <Link className="hover:text-white" to="/dashboard">Events</Link>
          <Link className="hover:text-white" to="/event-prep">Event Prep</Link>
          <Link className="hover:text-white" to="/chatbox">Group chat</Link>
        </nav>
      </div>
    </footer>
  );
}

export default Footer;
