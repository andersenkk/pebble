// Show passwords on the register page when the checkbox is checked...

document.addEventListener('DOMContentLoaded', () => {
  const showPasswordsCheckbox = document.getElementById('showPasswords');

  if (showPasswordsCheckbox) {
    showPasswordsCheckbox.addEventListener('change', function () {
      const type = this.checked ? 'text' : 'password';
      const passwordFields = [
        document.getElementById('floatingPassword'),
        document.getElementById('floatingConfirmPassword')
      ];

      passwordFields.forEach((field) => {
        if (field) {
          field.type = type;
        }
      });
    });
  }
});

