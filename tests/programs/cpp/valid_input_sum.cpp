#include <iostream>
using namespace std;

int main() {
    int a, b;
    cout << "Enter two numbers: ";
    cin >> a >> b;
    cout << endl << a << " + " << b << " = " << a + b << endl;
    if (a > b) {
        cout << "The larger is " << a << endl;
    } else {
        cout << "The larger is " << b << endl;
    }
    return 0;
}
