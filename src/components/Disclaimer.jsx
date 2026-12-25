import { APP_NAME } from '../config.js'

/** Small informational / trademark footer. Wording is a sensible default, not legal advice. */
export default function Disclaimer({ className = '' }) {
  return (
    <p className={`text-[10px] leading-snug text-slate-500 ${className}`} data-testid="disclaimer">
      {APP_NAME} is an informational geography game about drink origins, for people of legal drinking age. Please drink
      responsibly and never drink and drive. Drink names, brands and trademarks belong to their respective owners; {APP_NAME} is not
      affiliated with or endorsed by them. Photos are from Wikimedia Commons and credited where shown. Origins are
      approximate. No account is needed. The game counts plays with a random anonymous ID stored on your device, and keeps no
      name, email or location. If you send feedback, it goes to Indie Atlas SG without that ID.
    </p>
  )
}
