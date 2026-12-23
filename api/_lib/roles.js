// Ce que chaque rôle de l'équipe peut ouvrir dans l'administration
const ACCESS = {
  admin: ["overview", "shipments", "quotes", "clients", "parcels", "messages", "partners", "settings", "team"],
  transit: ["overview", "shipments", "quotes", "clients", "parcels", "messages"],
  china_cargo: ["parcels"],
};
export const sections = user => ACCESS[user?.role] || [];
export const can = (user, section) => sections(user).includes(section);
