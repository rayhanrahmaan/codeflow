#include <iostream>
using namespace std;

int main() {
    int marks[5] = {72, 85, 90, 64, 78};
    int sum = 0;
    int best = marks[0];
    for (int i = 0; i < 5; i++) {
        sum += marks[i];
        if (marks[i] > best) {
            best = marks[i];
        }
    }
    double average = sum / 5.0;
    cout << "Sum: " << sum << endl;
    cout << "Best: " << best << endl;
    cout << "Average: " << average << endl;
    return 0;
}
