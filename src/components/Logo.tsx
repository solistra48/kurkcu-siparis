// Karanlık modda yazısı beyaz olan kopyası görünür (hangisinin görüneceği index.css'te)
export const Logo = () => <>
  <img className="logo-acik" src={`${import.meta.env.BASE_URL}logo.png`} alt="Kürkçü Ticaret" />
  <img className="logo-koyu" src={`${import.meta.env.BASE_URL}logo-koyu.png`} alt="Kürkçü Ticaret" />
</>
