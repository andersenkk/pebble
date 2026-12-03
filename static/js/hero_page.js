document.addEventListener('DOMContentLoaded', () => {
  const signupForm = document.getElementById('signupForm');
  if (!signupForm) return;

  signupForm.addEventListener('submit', (event) => {
    if (!signupForm.checkValidity()) {
      event.preventDefault();
      event.stopPropagation();
    }
    signupForm.classList.add('was-validated');
  });
});
