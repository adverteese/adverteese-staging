const currentYear = new Date().getFullYear();

export const AdminFooter = () => {
  return (
    <footer className="border-t border-border bg-card px-4 sm:px-6 py-4 text-sm text-muted-foreground">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs sm:text-sm">© {currentYear} Adverteese.com All rights reserved.</p>
      </div>
    </footer>
  );
};

export default AdminFooter;
